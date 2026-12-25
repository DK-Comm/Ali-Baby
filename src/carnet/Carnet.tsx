import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { liveMeasures, Measure, measuredBy, METRICS, MetricKey } from '../growth/model'
import { Ruler } from '../growth/Ruler'
import { percentileOf, Sex, WHO, zScore } from '../growth/who'
import { dayKey, newId } from '../model'
import { dictate } from '../speech'
import { saveMeasure, setCarnet, State } from '../store'
import { Block, DOSES, PAGES, Page, pageOfPrinted, paperDate, ROUTES, SCHEDULE, TOC, VACCINE_NAMES, vaxKey, visitDate, visitStatus } from './pages'
import { Wave } from '../components/Wave'

/** Geste retour : ferme la fenêtre de saisie, puis le carnet. */
export const carnetBack: { current: () => boolean } = { current: () => false }

type Sheet =
  | { t: 'text'; key: string; label: string; multi?: boolean }
  | { t: 'date'; key: string; label: string; due?: string }
  | { t: 'list'; key: string; label: string; options: string[]; free?: boolean }
  | { t: 'nom'; key: string; lotKey: string; sec: string; label: string }
  | { t: 'dose'; key: string; label: string }
  | { t: 'sig'; key: string; label: string }
  | { t: 'apgar'; key: string }
  | { t: 'measure'; date: string | null }
  | { t: 'toc' }

const PAGE_W = 864
const PAGE_H = 522

const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86400000)
const fmtAge = (days: number) => {
  if (days < 61) return `${days} j`
  const m = Math.floor(days / 30.44)
  if (m < 24) return `${m} mois`
  const y = Math.floor(m / 12)
  return `${y} an${y > 1 ? 's' : ''}${m % 12 ? ` ${m % 12} m` : ''}`
}
const frDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' })
const fr1 = (v: number) => v.toFixed(1).replace('.', ',')
const grams = (g: number) => `${Math.round(g).toLocaleString('fr-CA').replace(/\u202f|\u00a0/g, ' ')} g`

const pct = (sex: string, key: MetricKey, ageDays: number, v: number) => {
  if (sex !== 'M' && sex !== 'F') return ''
  const z = zScore(WHO[key][sex as Sex], ageDays, key === 'weightG' ? v / 1000 : v)
  return z == null ? '' : `P${Math.round(percentileOf(z))}`
}

/** Doses prévues par section, dans l'ordre (pour proposer la date due). */
const dueBySec = (() => {
  const out: Record<string, number[]> = {}
  for (const v of SCHEDULE) for (const it of v.items) (out[it.sec] ??= []).push(v.m)
  return out
})()

/** Écran tourné d'un quart de tour quand le téléphone est tenu en portrait : le carnet est toujours en paysage. */
const useViewport = () => {
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight })
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  // Portrait : plus de rotation, la page s'affiche en fiche verticale (même contenu, même ordre).
  return { ...vp, rotated: false, fiche: vp.h > vp.w }
}

interface Ctx {
  s: State
  get: (k: string) => string
  open: (sh: Sheet) => void
  set: (k: string, v: string) => void
  go: (printed: number) => void
  measures: Measure[]
  showHome: boolean
  setShowHome: (b: boolean) => void
}

/** Valeur écrite à la main (bleu), valeur reprise de l'appli (« auto »), ou case vide. */
function V({ v, auto, hint }: { v: string; auto?: string; hint?: string }) {
  if (v) return <span className="cp-v">{v}</span>
  if (auto) return <span className="cp-v auto">{auto}</span>
  return hint ? <span className="cp-hint">{hint}</span> : null
}

function Sig({ v }: { v: string }) {
  if (!v) return null
  if (!v.startsWith('M')) return <span className="cp-v sig-txt">{v}</span>
  return (
    <svg className="cp-sig" viewBox="0 0 300 100" preserveAspectRatio="xMidYMid meet" aria-label="signature">
      <path d={v} fill="none" stroke="#2350c8" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const Box = ({ on }: { on: boolean }) => <b className={`cp-cb${on ? ' on' : ''}`}>{on ? '✓' : ''}</b>

/* --------------------------------- Pages --------------------------------- */

function Ident({ c }: { c: Ctx }) {
  const { get, open, set, s } = c
  const sexe = get('id.sexe') || s.settings.sex
  const T = (k: string, label: string) => ({ onClick: () => open({ t: 'text', key: k, label }) })
  return (
    <div className="cp-in">
      <div className="cp-ident-h">IDENTIFICATION</div>
      <div className="cp-line strong" {...T('id.nom', 'Nom')}>Nom : <V v={get('id.nom')} /></div>
      <div className="cp-line strong" {...T('id.prenom', 'Prénom')}>Prénom : <V v={get('id.prenom')} auto={s.settings.babyName} /></div>
      <div className="cp-line split">
        <span onClick={() => open({ t: 'date', key: 'id.dob', label: 'Date de naissance' })}>
          Date de naissance : <V v={paperDate(get('id.dob'))} auto={paperDate(s.settings.birthDate)} hint="ANNÉE / MOIS / JOUR" />
        </span>
        <span>
          Sexe : <span className="cp-opt" onClick={() => set('id.sexe', 'M')}><Box on={sexe === 'M'} /> Masculin</span>
          <span className="cp-opt" onClick={() => set('id.sexe', 'F')}><Box on={sexe === 'F'} /> Féminin</span>
        </span>
      </div>
      <div className="cp-line" {...T('id.nam', 'Numéro d’assurance maladie')}>Numéro d’assurance maladie : <V v={get('id.nam')} /></div>
      <div className="cp-line split">
        <span {...T('id.mereNom', 'Nom de la mère')}>Nom de la mère : <V v={get('id.mereNom')} /></span>
        <span {...T('id.merePrenom', 'Prénom de la mère')}>Prénom de la mère : <V v={get('id.merePrenom')} /></span>
      </div>
      <div className="cp-line split">
        <span {...T('id.pereNom', 'Nom du père')}>Nom du père : <V v={get('id.pereNom')} /></span>
        <span {...T('id.perePrenom', 'Prénom du père')}>Prénom du père : <V v={get('id.perePrenom')} /></span>
      </div>
      <div className="cp-line strong-b" {...T('id.tel', 'Numéro de téléphone actuel')}>
        Numéro de téléphone actuel : <V v={get('id.tel')} hint="(écrire au plomb pour corriger au besoin)" />
        <small className="cp-tiny">(en cas de perte du carnet)</small>
      </div>
    </div>
  )
}

function Toc({ c }: { c: Ctx }) {
  const half = Math.ceil(TOC.length / 2) + 1
  const col = (list: [string, number][]) => (
    <div className="cp-toc-col">
      {list.map(([t, n]) => (
        <div key={t} className="cp-toc-row" onClick={() => c.go(n)}>
          <span>{t}</span>
          <i />
          <b>{n}</b>
        </div>
      ))}
    </div>
  )
  return (
    <div className="cp-in">
      <div className="cp-h2">Table des matières</div>
      <div className="cp-toc">
        {col(TOC.slice(0, half))}
        {col(TOC.slice(half))}
      </div>
    </div>
  )
}

function Naissance({ c }: { c: Ctx }) {
  const { get, open, set, s } = c
  const birth = c.measures.find((m) => m.date === s.settings.birthDate)
  const T = (k: string, label: string) => ({ onClick: () => open({ t: 'text', key: k, label }) })
  const L = (k: string, label: string, options: string[]) => ({ onClick: () => open({ t: 'list', key: k, label, options }) })
  const M = { onClick: () => open({ t: 'measure', date: s.settings.birthDate || null }) }
  const radio = (k: string, opts: [string, string][]) =>
    opts.map(([id, label]) => (
      <span key={id} className="cp-opt" onClick={() => set(k, get(k) === id ? '' : id)}>
        <Box on={get(k) === id} /> {label}
      </span>
    ))
  return (
    <div className="cp-in">
      <div className="cp-h">NAISSANCE</div>
      <table className="cp-grid">
        <tbody>
          <tr>
            <td colSpan={2} {...T('nais.lieu', 'Lieu de naissance (localité)')}>Lieu de naissance (localité) <V v={get('nais.lieu')} /></td>
            <td {...T('nais.heure', 'Heure de naissance')}>Heure : <V v={get('nais.heure')} auto={s.settings.birthTime?.replace(':', ' h ')} /></td>
          </tr>
          <tr><td colSpan={3} {...T('nais.etab', 'Nom de l’établissement')}>Nom de l’établissement : <V v={get('nais.etab')} /></td></tr>
          <tr>
            <td colSpan={3} {...L('nais.gest', 'Nombre de semaines de gestation', Array.from({ length: 21 }, (_, i) => String(24 + i)))}>
              Nombre de semaines de gestation : <V v={get('nais.gest')} hint="▾" />
            </td>
          </tr>
          <tr><td colSpan={3}>Type d’accouchement : {radio('nais.acc', [['vag', 'par voie vaginale'], ['ces', 'par césarienne']])}</td></tr>
          <tr>
            <td className="w1" {...M}>Poids à la naissance : <V v={get('nais.poids')} auto={birth?.weightG ? grams(birth.weightG).replace(' g', '') : ''} /><i className="cp-u">/g</i></td>
            <td {...L('nais.groupe', 'Groupe sanguin', ['A', 'B', 'AB', 'O', 'Inconnu'])}>Groupe sanguin : <V v={get('nais.groupe')} hint="▾" /></td>
            <td onClick={() => open({ t: 'apgar', key: 'nais.apgar' })}>Apgar : <V v={get('nais.apgar')} hint="▾" /></td>
          </tr>
          <tr>
            <td className="w1" {...M}>Périmètre crânien : <V v={get('nais.pc')} auto={birth?.headCm ? fr1(birth.headCm) : ''} /><i className="cp-u">/cm</i></td>
            <td {...L('nais.rh', 'Facteur Rh', ['+', '−', 'Inconnu'])}>Facteur Rh : <V v={get('nais.rh')} hint="▾" /></td>
            <td {...M}>Taille : <V v={get('nais.taille')} auto={birth?.heightCm ? fr1(birth.heightCm) : ''} /><i className="cp-u">/cm</i></td>
          </tr>
          <tr><td colSpan={3}>Dépistage auditif initial : {radio('nais.dep', [['ok', 'Réussite'], ['refaire', 'À refaire en externe'], ['non', 'Non fait']])}</td></tr>
          <tr><td colSpan={3}>Reprise en externe : {radio('nais.rep', [['ok', 'Réussite'], ['surv', 'Réussite avec surveillance'], ['audio', 'Évaluation en audiologie']])}</td></tr>
        </tbody>
      </table>
    </div>
  )
}

function Croissance({ c, from, rows, head }: { c: Ctx; from: number; rows: number; head: boolean }) {
  const { s } = c
  const list = c.measures.filter((m) => c.showHome || measuredBy(m, s.settings.birthDate) === 'pro')
  const birth = s.settings.birthDate
  const lines = Array.from({ length: rows }, (_, i) => list[from + i] ?? null)
  const firstEmpty = list.length >= from && list.length < from + rows ? list.length - from : -1
  return (
    <div className="cp-in">
      {head && (
        <>
          <div className="cp-h">CROISSANCE <small>(observations du professionnel de la santé)</small></div>
          <label className="cp-home" onClick={(e) => e.stopPropagation()}>
            <input type="checkbox" checked={c.showHome} onChange={(e) => c.setShowHome(e.target.checked)} /> pesées maison aussi
          </label>
        </>
      )}
      <table className="cp-tab cro">
        {head && (
          <thead>
            <tr>
              <th>Date<small>(an/mois/jour)</small></th>
              <th>Âge</th>
              <th>Poids<em>/percentile</em><small>(en g ou en kg)</small></th>
              <th>Taille<em>/percentile</em><small>(en cm)</small></th>
              <th>Périmètre crânien<small>(en cm)</small></th>
            </tr>
          </thead>
        )}
        <tbody>
          {lines.map((m, i) => {
            const age = m && birth ? daysBetween(birth, m.date) : null
            const home = m && measuredBy(m, birth) !== 'pro'
            return (
              <tr key={i} className={home ? 'home' : ''} onClick={() => (m ? c.open({ t: 'measure', date: m.date }) : c.open({ t: 'measure', date: null }))}>
                <td>{m ? <span className="cp-v auto">{paperDate(m.date)}</span> : i === firstEmpty ? <span className="cp-hint">+ mesure</span> : null}</td>
                <td>{age != null && <span className="cp-v calc">{fmtAge(age)}</span>}</td>
                <td>{m?.weightG != null && <span className="cp-v auto">{grams(m.weightG)} <em>{pct(s.settings.sex, 'weightG', age ?? 0, m.weightG)}</em></span>}</td>
                <td>{m?.heightCm != null && <span className="cp-v auto">{fr1(m.heightCm)} <em>{pct(s.settings.sex, 'heightCm', age ?? 0, m.heightCm)}</em></span>}</td>
                <td>{m?.headCm != null && <span className="cp-v auto">{fr1(m.headCm)} <em>{pct(s.settings.sex, 'headCm', age ?? 0, m.headCm)}</em></span>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Notes({ c, from, rows, head }: { c: Ctx; from: number; rows: number; head: boolean }) {
  return (
    <div className="cp-in">
      {head && (
        <>
          <div className="cp-tiny">À l’usage de la personne qui administre les vaccins</div>
          <div className="cp-h2">Renseignements médicaux relatifs à la vaccination</div>
          <div className="cp-sub">(ex. : allergie de type anaphylactique, manifestations cliniques après la vaccination)</div>
        </>
      )}
      <div className={`cp-lines${head ? '' : ' full'}`}>
        {Array.from({ length: rows }, (_, i) => {
          const k = `notes.${from + i}`
          return (
            <div key={k} className="cp-ruled" onClick={() => c.open({ t: 'text', key: k, label: 'Renseignement médical', multi: true })}>
              <V v={c.get(k)} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

function VaxBlock({ c, b, compact }: { c: Ctx; b: Block; compact: boolean }) {
  const { get, open } = c
  const birth = c.s.settings.birthDate
  const due = (r: number) => {
    const m = dueBySec[b.sec]?.[r]
    return m != null && birth ? visitDate(birth, m) : undefined
  }
  const dateCell = (r: number, col: 'date' | 'lecture' = 'date', label = 'Date') => (
    <td onClick={() => open({ t: 'date', key: vaxKey(b.sec, r, col), label, due: col === 'date' ? due(r) : undefined })}>
      <V v={paperDate(get(vaxKey(b.sec, r, col)))} hint={r === firstFree && col === 'date' ? 'à remplir' : ''} />
    </td>
  )
  let firstFree = -1
  for (let r = b.from; r < b.from + b.rows; r++)
    if (!get(vaxKey(b.sec, r, 'date'))) {
      firstFree = r
      break
    }
  const std = (r: number) => (
    <tr key={`s${r}`}>
      {dateCell(r)}
      <td onClick={() => open({ t: 'nom', key: vaxKey(b.sec, r, 'nom'), lotKey: `vax.${b.sec}.${r}.lot`, sec: b.sec, label: 'Nom du vaccin' })}>
        <V v={get(vaxKey(b.sec, r, 'nom'))} />
        {get(`vax.${b.sec}.${r}.lot`) && <small className="cp-lot">lot {get(`vax.${b.sec}.${r}.lot`)}</small>}
      </td>
      <td onClick={() => open({ t: 'dose', key: vaxKey(b.sec, r, 'dose'), label: 'Dose / voie d’administration' })}><V v={get(vaxKey(b.sec, r, 'dose'))} /></td>
      <td onClick={() => open({ t: 'sig', key: vaxKey(b.sec, r, 'sig'), label: 'Signature' })}><Sig v={get(vaxKey(b.sec, r, 'sig'))} /></td>
    </tr>
  )
  const rows: ReactNode[] = []
  for (let r = b.from; r < b.from + b.rows; r++) {
    if (b.kind === 'std') rows.push(std(r))
    else if (b.kind === 'contre') {
      rows.push(std(r))
      rows.push(
        <tr key={`c${r}`} className="contre">
          <td />
          <td colSpan={3} onClick={() => open({ t: 'text', key: vaxKey(b.sec, r, 'contre'), label: b.contreLabel ?? 'Vaccin contre' })}>
            <span className="cp-lbl">{b.contreLabel}</span> <V v={get(vaxKey(b.sec, r, 'contre'))} />
          </td>
        </tr>,
      )
    } else {
      rows.push(
        <tr key={`h${r}`} className="tct-h"><th>Date<small>(an/mois/jour)</small></th><th colSpan={2}>Dose/voie adm.</th><th>Signature</th></tr>,
        <tr key={`a${r}`}>
          {dateCell(r)}
          <td colSpan={2} onClick={() => open({ t: 'dose', key: vaxKey(b.sec, r, 'dose'), label: 'Dose / voie d’administration' })}><V v={get(vaxKey(b.sec, r, 'dose'))} /></td>
          <td onClick={() => open({ t: 'sig', key: vaxKey(b.sec, r, 'sig'), label: 'Signature' })}><Sig v={get(vaxKey(b.sec, r, 'sig'))} /></td>
        </tr>,
        <tr key={`l${r}`} className="tct-h sub"><th /><th>Date de la lecture</th><th>Réaction <small>(en mm)</small></th><th>Signature</th></tr>,
        <tr key={`b${r}`}>
          <td />
          {dateCell(r, 'lecture', 'Date de la lecture')}
          <td onClick={() => open({ t: 'list', key: vaxKey(b.sec, r, 'reaction'), label: 'Réaction (en mm)', options: Array.from({ length: 31 }, (_, i) => `${i} mm`), free: true })}>
            <V v={get(vaxKey(b.sec, r, 'reaction'))} />
          </td>
          <td onClick={() => open({ t: 'sig', key: `vax.${b.sec}.${r}.sig2`, label: 'Signature' })}><Sig v={get(`vax.${b.sec}.${r}.sig2`)} /></td>
        </tr>,
      )
    }
  }
  return (
    <div className={`cp-block${compact ? ' compact' : ''}`}>
      {b.title && (
        <div className={`cp-vh${b.title.length > 80 ? ' long' : ''}`}>
          {b.title} {b.sub && <small>{b.sub}</small>}
        </div>
      )}
      <table className={`cp-tab vax ${b.kind}`}>
        {b.title && b.kind !== 'tct' && (
          <thead>
            <tr>
              <th>Date<small>(an/mois/jour)</small></th>
              <th>Nom du vaccin<small>(et numéro de lot)</small></th>
              <th>Dose/voie adm.</th>
              <th>Signature</th>
            </tr>
          </thead>
        )}
        <tbody>{rows}</tbody>
      </table>
    </div>
  )
}

/** Doses prévues de la section, rappelées discrètement au bas de la page. */
function Due({ c, secs }: { c: Ctx; secs: string[] }) {
  const birth = c.s.settings.birthDate
  if (!birth) return null
  const st = visitStatus(c.s.carnet)
  const parts: string[] = []
  for (const { visit, done } of st)
    visit.items.forEach((it, i) => {
      if (secs.includes(it.sec)) parts.push(`${visit.label}${visit.m < 24 ? ` (${paperDate(visitDate(birth, visit.m))})` : ''}${done[i] ? ' ✓' : ''}`)
    })
  if (!parts.length) return null
  return <div className="cp-due">prévu : {parts.join(' · ')}</div>
}

function PageView({ page, c }: { page: Page; c: Ctx }) {
  let inner: ReactNode = null
  switch (page.kind) {
    case 'cover':
      inner = (
        <div className="cp-cover">
          <div className="t">CARNET DE<br />VACCINATION</div>
          <div className="ticks" aria-hidden="true">|ı|ı|ı|ı|ı|ı|ı|ı|ı|</div>
          <div className="band"><b>{[c.get('id.prenom') || c.s.settings.babyName, c.get('id.nom')].filter(Boolean).join(' ')}</b>{c.s.settings.birthDate && <span>né·e le {frDay(c.s.settings.birthDate)}</span>}</div>
        </div>
      )
      break
    case 'intro':
      inner = (
        <div className="cp-intro">
          <div className="r">La vaccination,<br /><small>la meilleure protection</small></div>
          <p><b>Le présent carnet de vaccination est précieux.</b></p>
          <p>C’est le seul document où sont consignés tous les vaccins reçus. Il est important de le conserver durant toute votre vie et de le tenir à jour. Apportez-le à chaque visite médicale.</p>
          <p><b>Il est important de respecter le calendrier de vaccination afin d’obtenir une meilleure protection. Prenez rendez-vous aux âges recommandés afin d’éviter les retards.</b></p>
        </div>
      )
      break
    case 'ident':
      inner = <Ident c={c} />
      break
    case 'toc':
      inner = <Toc c={c} />
      break
    case 'naissance':
      inner = <Naissance c={c} />
      break
    case 'croissance':
      inner = <Croissance c={c} from={page.from} rows={page.rows} head={page.head} />
      break
    case 'notes':
      inner = <Notes c={c} from={page.from} rows={page.rows} head={page.head} />
      break
    case 'vax':
      inner = (
        <div className="cp-in">
          {page.blocks.map((b, i) => <VaxBlock key={i} c={c} b={b} compact={page.blocks.length > 1} />)}
          <Due c={c} secs={page.blocks.filter((b) => b.title).map((b) => b.sec)} />
        </div>
      )
      break
    case 'fj':
      inner = (
        <div className="cp-in">
          <div className="cp-h2">Fièvre jaune</div>
          <div className="cp-fj">Certificat international<br />de vaccination ou de prophylaxie<br />à brocher dans cette zone.</div>
        </div>
      )
      break
    case 'inside':
      inner = <div className="cp-inside" />
      break
    case 'back':
      inner = (
        <div className="cp-back">
          <div className="keep"><b>À CONSERVER.</b><br />Apportez-le à chaque visite médicale.</div>
        </div>
      )
      break
  }
  const blue = page.kind === 'cover' || page.kind === 'intro' || page.kind === 'back'
  const left = page.n != null && page.n % 2 === 0
  return (
    <div className={`cp-page${blue ? ' blue' : ''}`}>
      {inner}
      {page.n != null && <div className={`cp-n${left ? ' left' : ''}`}>{page.n}</div>}
    </div>
  )
}

/* ------------------------------- Saisies -------------------------------- */

function Calendar({ value, due, onPick }: { value: string; due?: string; onPick: (iso: string) => void }) {
  const today = dayKey(new Date())
  const start = value || due || today
  const [ym, setYm] = useState(() => start.slice(0, 7))
  const [y, m] = ym.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const lead = (first.getDay() + 6) % 7
  const n = new Date(y, m, 0).getDate()
  const shift = (d: number) => {
    const t = new Date(y, m - 1 + d, 1)
    setYm(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`)
  }
  const iso = (d: number) => `${ym}-${String(d).padStart(2, '0')}`
  return (
    <div className="cal">
      <div className="cal-h">
        <button onClick={() => shift(-12)} aria-label="Année précédente">«</button>
        <button onClick={() => shift(-1)} aria-label="Mois précédent">‹</button>
        <b>{first.toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' })}</b>
        <button onClick={() => shift(1)} aria-label="Mois suivant">›</button>
        <button onClick={() => shift(12)} aria-label="Année suivante">»</button>
      </div>
      <div className="cal-g">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <i key={i}>{d}</i>)}
        {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: n }, (_, i) => {
          const d = iso(i + 1)
          return (
            <button key={d} className={`${d === value ? 'sel' : ''}${d === today ? ' today' : ''}${d === due ? ' due' : ''}`} onClick={() => onPick(d)}>
              {i + 1}
            </button>
          )
        })}
      </div>
      <div className="cal-q">
        <button onClick={() => onPick(today)}>Aujourd’hui</button>
        {due && <button className="due" onClick={() => onPick(due)}>Date prévue : {paperDate(due)}</button>}
      </div>
    </div>
  )
}

function SigPad({ onSave }: { onSave: (path: string) => void }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const pts = useRef<string[]>([])
  const last = useRef<[number, number] | null>(null)
  const at = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const el = e.currentTarget
    // offsetX/Y sont dans le repère de l'élément, même quand le carnet est tourné.
    return [Math.round((e.nativeEvent.offsetX / el.offsetWidth) * 300), Math.round((e.nativeEvent.offsetY / el.offsetHeight) * 100)]
  }
  const draw = (a: [number, number], b: [number, number]) => {
    const ctx = cv.current!.getContext('2d')!
    const k = cv.current!.width / 300
    ctx.strokeStyle = '#2350c8'
    ctx.lineWidth = 3 * k
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(a[0] * k, a[1] * k)
    ctx.lineTo(b[0] * k, b[1] * k)
    ctx.stroke()
  }
  const clear = () => {
    pts.current = []
    cv.current!.getContext('2d')!.clearRect(0, 0, cv.current!.width, cv.current!.height)
  }
  return (
    <>
      <canvas
        ref={cv}
        className="sigpad"
        width={600}
        height={200}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          const p = at(e)
          last.current = p
          pts.current.push(`M${p[0]} ${p[1]}`)
        }}
        onPointerMove={(e) => {
          if (!last.current) return
          const p = at(e)
          draw(last.current, p)
          last.current = p
          pts.current.push(`L${p[0]} ${p[1]}`)
        }}
        onPointerUp={() => (last.current = null)}
      />
      <div className="row gap">
        <button className="btn ghost" onClick={clear}>Effacer</button>
        <button className="btn primary" onClick={() => pts.current.length && onSave(pts.current.join(''))}>Enregistrer la signature</button>
      </div>
    </>
  )
}

function MeasureSheet({ c, date, rotated, done }: { c: Ctx; date: string | null; rotated: boolean; done: () => void }) {
  const { s } = c
  const today = dayKey(new Date())
  const [d, setD] = useState(date ?? today)
  const [cal, setCal] = useState(false)
  const existing = c.measures.find((m) => m.date === d)
  const [by, setBy] = useState<'pro' | 'home'>('pro')
  const [draft, setDraft] = useState<Partial<Record<MetricKey, number>>>({})
  const last = (k: MetricKey) => [...c.measures].reverse().find((m) => m.date <= d && m[k] != null)?.[k] ?? null
  const age = s.settings.birthDate ? daysBetween(s.settings.birthDate, d) : 0
  const save = () => {
    const base: Measure = existing ?? { id: newId(), date: d, weightG: null, heightCm: null, headCm: null, author: s.profile?.name ?? '', updatedAt: '' }
    saveMeasure({ ...base, ...draft, by })
    done()
  }
  return (
    <div className="ms">
      <button className="chip" onClick={() => setCal((v) => !v)}>{paperDate(d)} · {fmtAge(age)}</button>
      {cal && (
        <Calendar
          value={d}
          onPick={(x) => {
            setD(x <= today ? x : today)
            setDraft({})
            setCal(false)
          }}
        />
      )}
      {METRICS.map((m) => {
        const own = existing?.[m.key] ?? null
        const touched = draft[m.key] != null
        const v = draft[m.key] ?? own ?? last(m.key) ?? m.start
        return (
          <div key={m.key} className={`ms-row${own == null && !touched ? ' idle' : ''}`}>
            <div className="ms-l">
              <span>{m.label}</span>
              <b>{own == null && !touched ? 'glisse pour mesurer' : m.fmt(v)}</b>
              {(own != null || touched) && <em>{pct(s.settings.sex, m.key, age, v)}</em>}
            </div>
            <Ruler metric={m} value={v} axis={rotated ? 'y' : 'x'} onChange={(x) => setDraft((o) => ({ ...o, [m.key]: x }))} />
          </div>
        )
      })}
      <div className="row ms-by">
        <span>Mesuré par</span>
        <div className="seg sm">
          <button className={by === 'pro' ? 'on' : ''} onClick={() => setBy('pro')}>Professionnel</button>
          <button className={by === 'home' ? 'on' : ''} onClick={() => setBy('home')}>Maison</button>
        </div>
      </div>
      <button className="btn primary" disabled={!Object.keys(draft).length && by === measuredBy(existing, s.settings.birthDate)} onClick={save}>
        Enregistrer · ajoutée aussi dans Poids
      </button>
    </div>
  )
}

function SheetView({ sh, c, rotated, close }: { sh: Sheet; c: Ctx; rotated: boolean; close: () => void }) {
  const [txt, setTxt] = useState(sh.t === 'text' || sh.t === 'list' || sh.t === 'nom' ? c.get(sh.key) : '')
  const [lot, setLot] = useState(sh.t === 'nom' ? c.get(sh.lotKey) : '')
  const [other, setOther] = useState(false)
  const [dose, setDose] = useState('')
  const [route, setRoute] = useState('')
  const [ap, setAp] = useState<[string, string]>(() => {
    const v = sh.t === 'apgar' ? c.get(sh.key).split('/').map((x) => x.trim()) : []
    return [v[0] ?? '', v[1] ?? '']
  })
  const put = (k: string, v: string) => {
    c.set(k, v)
    close()
  }
  let title = ''
  let body: ReactNode = null
  switch (sh.t) {
    case 'text':
      title = sh.label
      body = (
        <>
          {sh.multi ? (
            <textarea autoFocus rows={3} value={txt} onChange={(e) => setTxt(e.target.value)} />
          ) : (
            <input autoFocus value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && put(sh.key, txt.trim())} />
          )}
          <div className="row gap">
            <button className="btn ghost" onClick={() => dictate().then((t) => t && setTxt((o) => (o ? `${o} ${t}` : t))).catch(() => undefined)}><Wave size={16} /> Dicter</button>
            {c.get(sh.key) && <button className="btn ghost" onClick={() => put(sh.key, '')}>Effacer</button>}
            <button className="btn primary" onClick={() => put(sh.key, txt.trim())}>Enregistrer</button>
          </div>
        </>
      )
      break
    case 'date':
      title = sh.label
      body = (
        <>
          <Calendar value={c.get(sh.key)} due={sh.due} onPick={(d) => put(sh.key, d)} />
          {c.get(sh.key) && <button className="btn ghost" onClick={() => put(sh.key, '')}>Effacer la date</button>}
        </>
      )
      break
    case 'list':
      title = sh.label
      body = (
        <>
          <div className="pick">
            {sh.options.map((o) => (
              <button key={o} className={c.get(sh.key) === o ? 'on' : ''} onClick={() => put(sh.key, o)}>{o}</button>
            ))}
            {sh.free && <button onClick={() => setOther(true)}>Autre…</button>}
          </div>
          {other && (
            <div className="row gap">
              <input autoFocus value={txt} onChange={(e) => setTxt(e.target.value)} />
              <button className="btn primary" onClick={() => put(sh.key, txt.trim())}>OK</button>
            </div>
          )}
          {c.get(sh.key) && <button className="btn ghost" onClick={() => put(sh.key, '')}>Effacer</button>}
        </>
      )
      break
    case 'nom': {
      title = sh.label
      const names = VACCINE_NAMES[sh.sec] ?? []
      body = (
        <>
          <div className="pick">
            {names.map((o) => (
              <button key={o} className={txt === o ? 'on' : ''} onClick={() => { setTxt(o); setOther(false) }}>{o}</button>
            ))}
            <button className={other || (txt && !names.includes(txt)) ? 'on' : ''} onClick={() => setOther(true)}>Autre…</button>
          </div>
          {(other || (txt && !names.includes(txt))) && <input autoFocus placeholder="Nom du vaccin" value={txt} onChange={(e) => setTxt(e.target.value)} />}
          <label className="fld">
            <span>Numéro de lot</span>
            <input value={lot} onChange={(e) => setLot(e.target.value)} placeholder="ex. A21CB123A" />
          </label>
          <div className="row gap">
            {c.get(sh.key) && <button className="btn ghost" onClick={() => { c.set(sh.lotKey, ''); put(sh.key, '') }}>Effacer</button>}
            <button className="btn primary" disabled={!txt.trim()} onClick={() => { c.set(sh.lotKey, lot.trim()); put(sh.key, txt.trim()) }}>Enregistrer</button>
          </div>
        </>
      )
      break
    }
    case 'dose':
      title = sh.label
      body = (
        <>
          <div className="muted">Dose</div>
          <div className="pick">{DOSES.map((o) => <button key={o} className={dose === o ? 'on' : ''} onClick={() => setDose(o)}>{o}</button>)}</div>
          <div className="muted">Voie d’administration</div>
          <div className="pick">{ROUTES.map((o) => <button key={o} className={route === o ? 'on' : ''} onClick={() => setRoute(o)}>{o}</button>)}</div>
          <div className="row gap">
            {c.get(sh.key) && <button className="btn ghost" onClick={() => put(sh.key, '')}>Effacer</button>}
            <button className="btn primary" disabled={!dose && !route} onClick={() => put(sh.key, [dose, route].filter(Boolean).join(' · '))}>Enregistrer</button>
          </div>
        </>
      )
      break
    case 'sig':
      title = sh.label
      body = (
        <>
          <div className="muted">Signe avec le doigt, ou écris un nom.</div>
          <SigPad onSave={(p) => put(sh.key, p)} />
          <div className="row gap">
            <input placeholder="ou nom / initiales" value={txt} onChange={(e) => setTxt(e.target.value)} />
            <button className="btn ghost" disabled={!txt.trim()} onClick={() => put(sh.key, txt.trim())}>OK</button>
          </div>
          {c.get(sh.key) && <button className="btn ghost" onClick={() => put(sh.key, '')}>Effacer la signature</button>}
        </>
      )
      break
    case 'apgar':
      title = 'Indice d’Apgar'
      body = (
        <>
          {(['à 1 minute', 'à 5 minutes'] as const).map((lab, k) => (
            <div key={lab}>
              <div className="muted">{lab}</div>
              <div className="pick num">
                {Array.from({ length: 11 }, (_, i) => String(i)).map((o) => (
                  <button key={o} className={ap[k] === o ? 'on' : ''} onClick={() => setAp((a) => (k ? [a[0], o] : [o, a[1]]))}>{o}</button>
                ))}
              </div>
            </div>
          ))}
          <button className="btn primary" disabled={!ap[0]} onClick={() => put(sh.key, ap[1] ? `${ap[0]} / ${ap[1]}` : ap[0])}>Enregistrer</button>
        </>
      )
      break
    case 'measure':
      title = sh.date ? 'Mesure' : 'Nouvelle mesure'
      body = <MeasureSheet c={c} date={sh.date} rotated={rotated} done={close} />
      break
    case 'toc':
      title = 'Aller à la page'
      body = (
        <div className="toc-list">
          {([['Couverture', -1], ['Identification', 1], ...TOC] as [string, number][]).map(([t, n]) => (
            <button key={t} onClick={() => { c.go(n); close() }}>
              <span>{t}</span>
              <b>{n > 0 ? n : ''}</b>
            </button>
          ))}
        </div>
      )
      break
  }
  return (
    <div className="csheet-veil" onClick={close}>
      <div className="csheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="csheet-h">
          <b>{title}</b>
          <button className="x" onClick={close} aria-label="Fermer">×</button>
        </div>
        {body}
      </div>
    </div>
  )
}

/* --------------------------------- Livre --------------------------------- */

function Book({ s, onResume, onClose }: { s: State; onResume: () => void; onClose: () => void }) {
  const vp = useViewport()
  const [idx, setIdx] = useState(() => Math.min(PAGES.length - 1, Math.max(0, Number(localStorage.getItem('alibaby.carnetPage')) || 2)))
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [showHome, setShowHome] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.4)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const swipedAt = useRef(0)
  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const ro = new ResizeObserver(() => setScale(Math.min((el.offsetWidth - 16) / PAGE_W, (el.offsetHeight - 12) / PAGE_H)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const goIdx = (i: number) => {
    const n = Math.min(PAGES.length - 1, Math.max(0, i))
    setIdx(n)
    localStorage.setItem('alibaby.carnetPage', String(n))
  }
  carnetBack.current = () => {
    if (sheet) setSheet(null)
    else onResume()
    return true
  }
  const c: Ctx = {
    s,
    get: (k) => s.carnet[k]?.v ?? '',
    set: (k, v) => setCarnet({ [k]: v }),
    open: (sh) => {
      if (Date.now() - swipedAt.current > 350) setSheet(sh)
    },
    go: (n) => goIdx(n < 0 ? 0 : pageOfPrinted(n)),
    measures: liveMeasures(s.measures),
    showHome,
    setShowHome,
  }
  const page = PAGES[idx]
  // Mode fiche : chaque case d'un tableau reçoit le nom de sa colonne (affiché devant la valeur).
  useLayoutEffect(() => {
    if (!vp.fiche) return
    stage.current?.querySelectorAll('table').forEach((t) => {
      let head = [...t.querySelectorAll('thead th, thead td')].map((x) => (x as HTMLElement).innerText.trim())
      // Page de suite (sans en-tête) : mêmes colonnes que le tableau des vaccins.
      if (!head.length && t.classList.contains('vax') && !t.classList.contains('tct')) head = ['Date (an/mois/jour)', 'Nom du vaccin (et numéro de lot)', 'Dose/voie adm.', 'Signature']
      if (!head.length) return
      t.querySelectorAll('tbody tr').forEach((row) => [...row.children].forEach((cell, i) => cell.setAttribute('data-l', head[i] ?? '')))
    })
  })
  useLayoutEffect(() => {
    if (vp.fiche) stage.current?.scrollTo(0, 0)
  }, [idx, vp.fiche])
  return (
    <div className={`cbook${vp.fiche ? ' fiche' : ''}`}>
      <div className="cbook-top">
        <button className="tb" onClick={onResume}>Résumé</button>
        <div className="pg">
          <button onClick={() => goIdx(idx - 1)} disabled={idx === 0} aria-label="Page précédente">‹</button>
          <span>{page.n != null ? `page ${page.n}` : idx === 0 ? 'couverture' : idx === PAGES.length - 1 ? 'dos' : 'intérieur'} · {idx + 1} / {PAGES.length}</span>
          <button onClick={() => goIdx(idx + 1)} disabled={idx === PAGES.length - 1} aria-label="Page suivante">›</button>
        </div>
        <button className="tb" onClick={() => setSheet({ t: 'toc' })}>Sommaire ▾</button>
        <button className="tb x" onClick={onClose} aria-label="Fermer le carnet">×</button>
      </div>
      <div
        ref={stage}
        className="cbook-stage"
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const st = swipe.current
          swipe.current = null
          if (!st) return
          const dx = vp.rotated ? e.clientY - st.y : e.clientX - st.x
          const dy = vp.rotated ? st.x - e.clientX : e.clientY - st.y
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.3) {
            swipedAt.current = Date.now()
            goIdx(idx + (dx < 0 ? 1 : -1))
          }
        }}
      >
        <div className="cp-scale" style={vp.fiche ? undefined : { transform: `scale(${scale})`, width: PAGE_W, height: PAGE_H }}>
          <PageView page={page} c={c} />
        </div>
      </div>
      {sheet && <SheetView key={JSON.stringify(sheet)} sh={sheet} c={c} rotated={vp.rotated} close={() => setSheet(null)} />}
    </div>
  )
}

/* ------------------------------- Résumé --------------------------------- */

export function CarnetTab({ s, onExit }: { s: State; onExit: () => void }) {
  const [book, setBook] = useState(() => localStorage.getItem('alibaby.carnetMode') !== 'resume')
  const openBook = (b: boolean) => {
    setBook(b)
    localStorage.setItem('alibaby.carnetMode', b ? 'book' : 'resume')
  }
  useEffect(() => {
    if (!book) carnetBack.current = () => false
  }, [book])
  const birth = s.settings.birthDate
  const st = visitStatus(s.carnet)
  const next = st.find((x) => x.done.some((d) => !d))
  const today = dayKey(new Date())
  const ms = liveMeasures(s.measures).filter((m) => measuredBy(m, birth) === 'pro')
  const lastPro = ms[ms.length - 1]
  const filled = Object.values(s.carnet).filter((x) => x.v).length
  return (
    <>
      <div className="page">
        <div className="topbar">
          <div>
            <h1>Carnet de vaccination</h1>
            <div className="sub">{filled} case{filled > 1 ? 's' : ''} remplie{filled > 1 ? 's' : ''} · partagé avec l’autre téléphone</div>
          </div>
        </div>
        <button className="cta" onClick={() => openBook(true)}>Ouvrir le carnet</button>
        {!birth && <div className="note">Renseigne la date de naissance dans Réglages pour calculer les dates des vaccins.</div>}
        {next && birth && (
          <div className="card">
            <h2>Prochain rendez-vous · {next.visit.label}</h2>
            <div className="big">{next.visit.m < 24 ? frDay(visitDate(birth, next.visit.m)) : next.visit.label}</div>
            {next.visit.m < 24 && (
              <div className="muted">
                {(() => {
                  const dd = daysBetween(today, visitDate(birth, next.visit.m))
                  return dd > 0 ? `dans ${dd} jour${dd > 1 ? 's' : ''}` : dd === 0 ? 'aujourd’hui' : `en retard de ${-dd} jour${dd < -1 ? 's' : ''}`
                })()}
                {next.visit.note ? ` · ${next.visit.note}` : ''}
              </div>
            )}
            <div className="chips">
              {next.visit.items.map((it, i) => <span key={i} className={`chip${next.done[i] ? ' done' : ''}`}>{next.done[i] ? '✓ ' : ''}{it.name}</span>)}
            </div>
          </div>
        )}
        <div className="card">
          <h2>Calendrier de vaccination</h2>
          <div className="vlist">
            {st.map(({ visit, done }) => (
              <div key={visit.label} className={`vrow${done.every(Boolean) ? ' ok' : ''}`}>
                <div className="vd">
                  <b>{visit.label}</b>
                  {birth && visit.m < 24 && <small>{paperDate(visitDate(birth, visit.m))}</small>}
                </div>
                <div className="vi">{visit.items.map((it, i) => <span key={i}>{done[i] ? '✓' : '○'} {it.name}</span>)}</div>
              </div>
            ))}
          </div>
          <div className="muted" style={{ fontSize: 12.5 }}>Calendrier régulier du Québec (MSSS, juin 2025). Une dose compte quand sa date est notée dans le carnet.</div>
        </div>
        {lastPro && (
          <div className="card">
            <h2>Dernière mesure du professionnel</h2>
            <div>{paperDate(lastPro.date)} · {METRICS.filter((m) => lastPro[m.key] != null).map((m) => m.fmt(lastPro[m.key] as number)).join(' · ')}</div>
          </div>
        )}
      </div>
      {book && <Book s={s} onResume={() => openBook(false)} onClose={() => { openBook(false); onExit() }} />}
    </>
  )
}
