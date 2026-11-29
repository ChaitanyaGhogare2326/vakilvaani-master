// Advocate tools use the selected interface language; client messages use the client's language.
// Hands-free: every input is dictation-friendly (browser mic or Wispr Flow).
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { MATTER_LABEL, tr, useT } from '../i18n'
import { MicPanel, Speakable } from '../components'
import { assessDayLoad, findClashes, parseHearing, validTime, type Hearing, type ParsedHearing } from '../lib/calendar'
import { clientUpdate } from '../lib/clientUpdate'
import { aiTranslate } from '../lib/ai'
import { prettyDate } from '../lib/explain'
import { getState, setState, useStore, type Matter } from '../store'
import { SAMPLE_JUDGMENTS } from '../sampleData'
import { authConfigured } from '../lib/auth'
import { listReceivedBriefs, setBriefRead } from '../lib/briefSharing'

const LANG_NATIVE = { mr: 'मराठी', hi: 'हिन्दी', en: 'English' } as const
const LOCALE = { mr: 'mr-IN', hi: 'hi-IN', en: 'en-IN' } as const

// ---------------------------------------------------------------- Screen 5: Inbox
export function InboxScreen() {
  const { t, lang } = useT()
  const localBriefs = useStore((s) => s.briefs)
  const hearings = useStore((s) => s.hearings)
  const [remoteBriefs, setRemoteBriefs] = useState<import('../store').Brief[]>([])
  const [loadingBriefs, setLoadingBriefs] = useState(authConfigured)
  const [inboxError, setInboxError] = useState('')
  const briefs = authConfigured ? remoteBriefs : localBriefs
  useEffect(() => {
    if (!authConfigured) return
    let live = true
    listReceivedBriefs().then((received) => {
      if (!live) return
      setRemoteBriefs(received)
      setState((s) => {
        const matters = received.filter((b) => !s.matters.some((m) => m.id === b.id)).map((b) => ({
          id: b.id,
          client: b.citizenName,
          lang: b.lang,
          title: `${MATTER_LABEL[b.summary.matterType].en} matter`,
          summary: b.summary,
          docs: b.sharedDocs.map((doc) => ({ title: doc.title, lines: doc.lines })),
          missingDocs: b.missingDocs,
          timeline: [{ at: b.createdAt, kind: 'brief' as const, text: b.text }],
          feeType: '' as const,
        }))
        return { ...s, briefs: received, matters: [...matters, ...s.matters] }
      })
    }).catch(() => { if (live) setInboxError(tr('briefLoadError', getState().lang)) }).finally(() => { if (live) setLoadingBriefs(false) })
    return () => { live = false }
  }, [])
  const weekAhead = (() => {
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const now = new Date()
    const end = new Date(now)
    end.setDate(end.getDate() + 7)
    return hearings.filter((h) => h.date >= iso(now) && h.date <= iso(end)).length
  })()
  const [urgentOnly, setUrgentOnly] = useState(false)
  const [type, setType] = useState('all')
  const shown = briefs.filter((b) => (!urgentOnly || b.summary.urgent) && (type === 'all' || b.summary.matterType === type))
  const markRead = async (id: string) => {
    if (authConfigured) {
      try { await setBriefRead(id) } catch { setInboxError(t('briefReadError')); return }
      setRemoteBriefs((all) => all.map((b) => b.id === id ? { ...b, read: true } : b))
    }
    setState((s) => ({ ...s, briefs: s.briefs.map((b) => (b.id === id ? { ...b, read: true } : b)) }))
  }
  return (
    <section>
      <h1>{t('advInbox')}</h1>
      {inboxError && <p className="warn" role="alert">{inboxError}</p>}
      {loadingBriefs && <p className="muted">{t('loadingBriefs')}</p>}
      <div className="stats">
        <div className="stat"><b>{briefs.length}</b><span>{t('briefs')}</span></div>
        <div className="stat"><b>{briefs.filter((b) => !b.read).length}</b><span>{t('unread')}</span></div>
        <div className="stat stat--red"><b>{briefs.filter((b) => b.summary.urgent).length}</b><span>{t('urgent')}</span></div>
        <div className="stat"><b>{weekAhead}</b><span>{t('hearingsNextSevenDays')}</span></div>
      </div>
      <div className="row">
        <label className="check"><input type="checkbox" checked={urgentOnly} onChange={() => setUrgentOnly(!urgentOnly)} /><span>{t('urgentOnly')}</span></label>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label={t('fieldType')}>
          <option value="all">{t('allMatterTypes')}</option>
          {Object.keys(MATTER_LABEL).map((k) => <option key={k} value={k}>{MATTER_LABEL[k][lang]}</option>)}
        </select>
      </div>
      {shown.length === 0 && !loadingBriefs && <p className="muted">{t(authConfigured ? 'noBriefsAccount' : 'noBriefsDemo')}</p>}
      {shown.map((b) => (
        <div className={'card' + (b.read ? '' : ' unread')} key={b.id}>
          <h2 className="with-avatar"><span className="avatar" aria-hidden>{b.citizenName.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</span>{b.citizenName} · {MATTER_LABEL[b.summary.matterType][lang]} {b.summary.urgent && <span className="tag red">{t('urgent')}</span>}</h2>
          <p className="muted small">{b.id} · {new Date(b.createdAt).toLocaleString(LOCALE[lang])} · {t('clientSpeaks')} {LANG_NATIVE[b.lang]} · {t('slot')} {b.slot}</p>
          <p><b>{t('keyDates')}:</b> {b.summary.dates.length ? b.summary.dates.map((d) => prettyDate(d.iso, lang)).join(', ') : t('noneGiven')}</p>
          <p><b>{t('documentsProvided')}:</b> {b.sharedDocs.length ? b.sharedDocs.map((d) => d.title).join(', ') : t('noneGiven')}</p>
          <p><b>{t('missing')}:</b> {b.missingDocs.length ? b.missingDocs.join(', ') : t('nothingMissing')}</p>
          <Speakable text={b.text} lang={b.lang} />
          <div className="row">
            {!b.read && <button className="btn ghost" onClick={() => void markRead(b.id)}>{t('markAsRead')}</button>}
            <Link className="btn" to={`/advocate/matter/${b.id}`}>{t('openMatterFile')}</Link>
          </div>
        </div>
      ))}
    </section>
  )
}

// ---------------------------------------------------------------- Screen 6: Voice calendar
export function CalendarScreen() {
  const { t, lang } = useT()
  const hearings = useStore((s) => s.hearings)
  const [p, setP] = useState<ParsedHearing | null>(null)
  const [saved, setSaved] = useState('')
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const tIso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`
  const clashes = p ? findClashes(p, hearings) : []
  const dayLoad = p?.date && p.court ? assessDayLoad(p, hearings) : null
  const sorted = [...hearings].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))

  const save = () => {
    if (!p || p.missing.length || (p.time !== '' && !validTime(p.time)) || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return
    const h: Hearing = { id: 'H' + Date.now(), client: p.client, date: p.date, time: p.time, court: p.court }
    setState((s) => ({
      ...s,
      hearings: [...s.hearings, h],
      matters: s.matters.map((m) => (m.client.toLowerCase() === h.client.toLowerCase() ? { ...m, timeline: [...m.timeline, { at: new Date().toISOString(), kind: 'hearing', text: `Hearing ${prettyDate(h.date, lang)} ${h.time}, ${h.court}` }] } : m)),
    }))
    setSaved(`${t('saved')}: ${h.client}, ${prettyDate(h.date, lang)} ${h.time}, ${h.court}`)
    setP(null)
  }
  const edit = (k: keyof Omit<ParsedHearing, 'missing'>, v: string) => {
    if (!p) return
    const next = { ...p, [k]: v }
    next.missing = (['client', 'date', 'court'] as const).filter((x) => !next[x])
    setP(next)
  }

  return (
    <section>
      <h1>{t('advCalendar')}</h1>
      <p className="muted small">{t('calendarIntro')}</p>
      <MicPanel lang={lang} prompt={t('hearingExample')} onDone={(text) => { setSaved(''); setP(parseHearing(text)) }} />
      {p && (
        <div className="card">
          <h2>{t('newHearing')}</h2>
          {(['client', 'date', 'time', 'court'] as const).map((k) => (
            <label key={k} className="field">
              <span>{t(k === 'client' ? 'fieldClient' : k === 'date' ? 'fieldDate' : k === 'time' ? 'fieldTime' : 'fieldCourt')}{p.missing.includes(k) && <b className="red"> {t('missingAdd')}</b>}</span>
              <input type={k === 'date' ? 'date' : k === 'time' ? 'time' : 'text'} value={p[k]} onChange={(e) => edit(k, e.target.value)} />
            </label>
          ))}
          {clashes.length > 0 && (
            <div className="urgent">⚠️ {t(dayLoad?.severity === 'high' ? 'severityHigh' : dayLoad?.severity === 'medium' ? 'severityMedium' : 'severityLow')} {t('travelConflict')} · {dayLoad?.matterCount} {t('mattersAcross')} {dayLoad?.courtCount} {t('fieldCourt')}. {t('existingEntries')}: {clashes.map((c) => `${c.client}${c.time ? ` ${c.time}` : ''}, ${c.court}`).join('; ')}. {t('travelDisclaimer')}</div>
          )}
          {dayLoad && !clashes.length && dayLoad.matterCount > 1 && (
            <div className="warn">{t('sameDayLoad')}: {dayLoad.matterCount} {t('mattersAt')} {dayLoad.courtCount} {t('fieldCourt')} ({t(dayLoad.severity === 'high' ? 'severityHigh' : dayLoad.severity === 'medium' ? 'severityMedium' : 'severityLow')}). {t('verifyCauseList')}</div>
          )}
          <div className="row">
            <button className="btn primary" disabled={p.missing.length > 0 || (p.time !== '' && !validTime(p.time))} onClick={save}>{clashes.length ? t('saveWithWarning') : t('saveHearing')}</button>
            <button className="btn ghost" onClick={() => setP(null)}>{t('cancel')}</button>
          </div>
        </div>
      )}
      {saved && <p className="ok-text">✓ {saved}</p>}
      <div className="card">
        <h2>{t('tomorrow')}</h2>
        {sorted.filter((h) => h.date === tIso).length ? (
          <ul>{sorted.filter((h) => h.date === tIso).map((h) => <li key={h.id}>{h.time ? `${h.time} · ` : ''}{h.client} · {h.court}</li>)}</ul>
        ) : <p className="muted">{t('noHearingsTomorrow')}</p>}
      </div>
      <div className="card">
        <h2>{t('allHearings')}</h2>
        <ul className="hearings">
          {sorted.map((h) => {
            const c = findClashes(h, hearings, h.id)
            return <li key={h.id} className={c.length ? 'red' : ''}>{prettyDate(h.date, lang)}{h.time ? ` · ${h.time}` : ''} · {h.client} · {h.court} {h.sample && <span className="tag">{t('sampleTag')}</span>} {c.length > 0 && `⚠️ ${t('clash')}`}</li>
          })}
        </ul>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- Screen 7: Matter files
export function MattersScreen() {
  const { t } = useT()
  const matters = useStore((s) => s.matters)
  return (
    <section>
      <h1>{t('matterFiles')}</h1>
      {matters.map((m) => (
        <Link key={m.id} className="card linkcard" to={`/advocate/matter/${m.id}`}>
          <b>{m.client}</b> · {m.title} {m.sample && <span className="tag">{t('sampleTag')}</span>}
          <span className="muted small"> · {m.id} · {LANG_NATIVE[m.lang]}</span>
        </Link>
      ))}
    </section>
  )
}

export function MatterScreen() {
  const { t, lang } = useT()
  const { id } = useParams()
  const nav = useNavigate()
  const m = useStore((s) => s.matters.find((x) => x.id === id))
  const [draftMsg, setDraftMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [task, setTask] = useState('')
  if (!m) return <section><p>{t('matterNotFound')}</p><button className="btn" onClick={() => nav('/advocate/matters')}>{t('back')}</button></section>

  const update = (fn: (m: Matter) => Matter) => setState((s) => ({ ...s, matters: s.matters.map((x) => (x.id === m.id ? fn(x) : x)) }))
  const add = (kind: Matter['timeline'][number]['kind'], text: string) => update((x) => ({ ...x, timeline: [...x.timeline, { at: new Date().toISOString(), kind, text }] }))

  const fromNote = async (note: string) => {
    add('note', note)
    setBusy(true)
    let msg = clientUpdate(note, m.client, m.lang)
    // With AI available, translate the advocate's own words instead of using the template.
    if (m.lang !== 'en') {
      const ai = await aiTranslate(`Hello ${m.client}. ${note}`, m.lang, [m.client])
      if (ai) msg = ai
    }
    setDraftMsg(msg)
    setBusy(false)
  }

  return (
    <section>
      <button className="btn ghost small" onClick={() => nav(-1)}>← {t('back')}</button>
      <h1>{m.client}</h1>
      <p className="muted">{m.title} · {m.id} · {t('clientLanguage')}: {LANG_NATIVE[m.lang]} {m.sample && <span className="tag">{t('sampleTag')}</span>}</p>

      <div className="card">
        <h2>{t('feeType')}</h2>
        <select value={m.feeType} onChange={(e) => update((x) => ({ ...x, feeType: e.target.value as Matter['feeType'] }))}>
          <option value="">{t('notSet')}</option>
          <option value="consultation">{t('perConsultation')}</option>
          <option value="per_hearing">{t('perHearing')}</option>
          <option value="fixed">{t('feeFixed')}</option>
        </select>
      </div>

      {(m.docs.length > 0 || m.missingDocs.length > 0) && (
        <div className="card">
        <h2>{t('documents')}</h2>
          {m.docs.map((d, i) => <details key={i}><summary>📄 {d.title}</summary><ul>{d.lines.map((l, j) => <li key={j}>{l}</li>)}</ul></details>)}
          {m.missingDocs.length > 0 && <p><b>{t('missing')}:</b> {m.missingDocs.join(', ')}</p>}
        </div>
      )}

      <div className="card">
        <h2>{t('postHearing')}</h2>
        <MicPanel lang={lang} prompt={t('dictateOutcome')} onDone={fromNote} minWords={2} />
        {busy && <p className="muted">{t('preparingMessage')}</p>}
        {draftMsg && (
          <div className="approve">
            <p className="muted small">{t('draftInLanguage')} {LANG_NATIVE[m.lang]} {t('checkEdit')}:</p>
            <textarea value={draftMsg} onChange={(e) => setDraftMsg(e.target.value)} rows={4} />
            <Speakable text={draftMsg} lang={m.lang} />
            <div className="row">
              <button className="btn primary" onClick={() => { add('client_update', draftMsg); setDraftMsg('') }}>✓ {t('approveSave')}</button>
              <button className="btn ghost" onClick={() => setDraftMsg('')}>{t('discard')}</button>
            </div>
            <p className="muted small">{t('updateNotSent')}</p>
          </div>
        )}
      </div>

      <div className="card">
        <h2>{t('tasks')}</h2>
        <div className="row">
          <input aria-label={t('tasks')} value={task} onChange={(e) => setTask(e.target.value)} placeholder={t('addTaskPlaceholder')} />
          <button className="btn" disabled={!task.trim()} onClick={() => { add('task', task.trim()); setTask('') }}>{t('add')}</button>
        </div>
      </div>

      <div className="card">
        <h2>{t('timeline')}</h2>
        <ul className="timeline">
          {[...m.timeline].reverse().map((e, i) => (
            <li key={i}><span className="tag">{t(e.kind === 'client_update' ? 'timelineClientUpdate' : e.kind === 'brief' ? 'timelineBrief' : e.kind === 'hearing' ? 'timelineHearing' : e.kind === 'note' ? 'timelineNote' : 'timelineTask')}</span> <span className="muted small">{new Date(e.at).toLocaleString(LOCALE[lang])}</span><br />{e.text}</li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h2>{t('relatedJudgments')}</h2>
        <p className="muted small">{t('verifySource')}</p>
        <ul>{SAMPLE_JUDGMENTS.map((j) => <li key={j.title}><b>{j.title}</b> ({j.court}, {j.year}): {j.about} <a href={j.link} target="_blank" rel="noreferrer">{t('source')} ↗</a></li>)}</ul>
      </div>
    </section>
  )
}
