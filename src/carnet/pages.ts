// Carnet de vaccination du Québec (MSSS, 24-278-38F) reconstruit page par page, en paysage.
// Les pages vierges sont décrites ici ; le PDF officiel n'est pas copié dans l'appli.
// Numéros : `n` = numéro imprimé en bas de page (null pour les couvertures).

export type Col = 'date' | 'nom' | 'dose' | 'sig' | 'lecture' | 'reaction' | 'contre'

/** Bloc de lignes d'une section de vaccin. `from` = rang de la première ligne de la section sur cette page. */
export interface Block {
  sec: string
  title?: string // titre de la section (absent sur une page de suite)
  sub?: string // précision en petit à côté du titre
  from: number
  rows: number
  kind: 'std' | 'contre' | 'tct'
  contreLabel?: string // libellé de la ligne « Vaccin contre : » (ou « Immunoglobulines… contre : »)
}

export type Page =
  | { kind: 'cover' | 'intro' | 'back' | 'inside' | 'fj'; n: number | null }
  | { kind: 'ident' | 'toc' | 'naissance'; n: number }
  | { kind: 'croissance'; n: number; from: number; rows: number; head: boolean }
  | { kind: 'notes'; n: number; from: number; rows: number; head: boolean }
  | { kind: 'vax'; n: number; blocks: Block[]; head?: string }

const DCAT = 'Diphtérie (D ou d) - Coqueluche (Ca ou ca) - Tétanos (T) - Hépatite B (HB) - Poliomyélite (VPI) - Infections à Hæmophilus influenzæ de type b (Hib)'
const VRESP = { title: 'Virus respiratoires', sub: '(ex. : Grippe, COVID-19, infection par le virus respiratoire syncytial)' }
const VC = 'Vaccin contre :'

export const PAGES: Page[] = [
  { kind: 'cover', n: null },
  { kind: 'intro', n: null },
  { kind: 'ident', n: 1 },
  { kind: 'toc', n: 2 },
  { kind: 'naissance', n: 3 },
  { kind: 'croissance', n: 4, from: 0, rows: 9, head: true },
  { kind: 'croissance', n: 5, from: 9, rows: 10, head: false },
  { kind: 'notes', n: 6, from: 0, rows: 8, head: true },
  { kind: 'notes', n: 7, from: 8, rows: 11, head: false },
  { kind: 'vax', n: 8, blocks: [{ sec: 'dcat', title: DCAT, from: 0, rows: 8, kind: 'std' }] },
  { kind: 'vax', n: 9, blocks: [{ sec: 'dcat', from: 8, rows: 10, kind: 'std' }] },
  { kind: 'vax', n: 10, blocks: [{ sec: 'rota', title: 'Gastroentérites à rotavirus', from: 0, rows: 8, kind: 'std' }] },
  { kind: 'vax', n: 11, blocks: [{ sec: 'pneumo', title: 'Infections à pneumocoque', from: 0, rows: 8, kind: 'std' }] },
  { kind: 'vax', n: 12, blocks: [{ sec: 'rro', title: 'Rougeole (R) - Rubéole (R) - Oreillons (O) - Varicelle (Var)', from: 0, rows: 8, kind: 'std' }] },
  { kind: 'vax', n: 13, blocks: [{ sec: 'meningo', title: 'Infections à méningocoque', from: 0, rows: 8, kind: 'std' }] },
  {
    kind: 'vax',
    n: 14,
    blocks: [
      { sec: 'hepab', title: 'Hépatite A et hépatite B (vaccin combiné)', from: 0, rows: 3, kind: 'std' },
      { sec: 'hepa', title: 'Hépatite A', from: 0, rows: 3, kind: 'std' },
    ],
  },
  {
    kind: 'vax',
    n: 15,
    blocks: [
      { sec: 'hepb', title: 'Hépatite B', from: 0, rows: 3, kind: 'std' },
      { sec: 'vph', title: 'Virus du papillome humain (VPH)', from: 0, rows: 3, kind: 'std' },
    ],
  },
  { kind: 'vax', n: 16, blocks: [{ sec: 'vresp', ...VRESP, from: 0, rows: 8, kind: 'std' }] },
  { kind: 'vax', n: 17, blocks: [{ sec: 'vresp', from: 8, rows: 10, kind: 'std' }] },
  { kind: 'vax', n: 18, blocks: [{ sec: 'vresp', ...VRESP, from: 18, rows: 8, kind: 'std' }] },
  { kind: 'vax', n: 19, blocks: [{ sec: 'vresp', from: 26, rows: 11, kind: 'std' }] },
  { kind: 'vax', n: 20, blocks: [{ sec: 'zona', title: 'Zona', from: 0, rows: 8, kind: 'std' }] },
  { kind: 'vax', n: 21, blocks: [{ sec: 'tct', title: 'Test cutané à la tuberculine (TCT)', from: 0, rows: 2, kind: 'tct' }] },
  { kind: 'vax', n: 22, blocks: [{ sec: 'tct', title: 'Test cutané à la tuberculine (TCT)', from: 2, rows: 2, kind: 'tct' }] },
  {
    kind: 'vax',
    n: 23,
    blocks: [
      { sec: 'tuberc', title: 'Tuberculose', from: 0, rows: 3, kind: 'std' },
      { sec: 'rage', title: 'Rage', from: 0, rows: 3, kind: 'std' },
    ],
  },
  { kind: 'vax', n: 24, blocks: [{ sec: 'rage', title: 'Rage', from: 3, rows: 8, kind: 'std' }] },
  { kind: 'vax', n: 25, blocks: [{ sec: 'autres', title: 'Autres vaccins', from: 0, rows: 3, kind: 'contre', contreLabel: VC }] },
  { kind: 'vax', n: 26, blocks: [{ sec: 'autres', title: 'Autres vaccins', from: 3, rows: 3, kind: 'contre', contreLabel: VC }] },
  { kind: 'vax', n: 27, blocks: [{ sec: 'autres', from: 6, rows: 4, kind: 'contre', contreLabel: VC }] },
  { kind: 'vax', n: 28, blocks: [{ sec: 'autres', title: 'Autres vaccins', from: 10, rows: 3, kind: 'contre', contreLabel: VC }] },
  {
    kind: 'vax',
    n: 29,
    blocks: [{ sec: 'immuno', title: 'Immunoglobulines et anticorps monoclonaux', from: 0, rows: 3, kind: 'contre', contreLabel: 'Immunoglobulines/anticorps monoclonaux contre :' }],
  },
  { kind: 'vax', n: 30, blocks: [{ sec: 'voy', title: 'Voyageurs', sub: '(ex. : typhoïde, encéphalite japonaise)', from: 0, rows: 3, kind: 'contre', contreLabel: VC }] },
  { kind: 'vax', n: 31, blocks: [{ sec: 'voy', title: 'Voyageurs', sub: '(ex. : typhoïde, encéphalite japonaise)', from: 3, rows: 3, kind: 'contre', contreLabel: VC }] },
  { kind: 'fj', n: 32 },
  { kind: 'inside', n: null },
  { kind: 'back', n: null },
]

/** Table des matières (page 2) : intitulé → numéro imprimé. */
export const TOC: [string, number][] = [
  ['Naissance', 3],
  ['Croissance', 4],
  ['Renseignements médicaux relatifs à la vaccination', 6],
  [DCAT, 8],
  ['Gastroentérites à rotavirus', 10],
  ['Infections à pneumocoque', 11],
  ['Rougeole (R) - Rubéole (R) - Oreillons (O) - Varicelle (Var)', 12],
  ['Infections à méningocoque', 13],
  ['Hépatite A et hépatite B (vaccin combiné)', 14],
  ['Hépatite A', 14],
  ['Hépatite B', 15],
  ['Virus du papillome humain (VPH)', 15],
  ['Virus respiratoires (ex. : Grippe, COVID-19, infection par le virus respiratoire syncytial)', 16],
  ['Zona', 20],
  ['Test cutané à la tuberculine (TCT)', 21],
  ['Tuberculose', 23],
  ['Rage', 23],
  ['Autres vaccins', 25],
  ['Immunoglobulines et anticorps monoclonaux', 29],
  ['Voyageurs (ex. : typhoïde, encéphalite japonaise)', 30],
  ['Fièvre jaune', 32],
]

export const pageOfPrinted = (n: number) => PAGES.findIndex((p) => p.n === n)

/** Suggestions de noms commerciaux par section (liste modifiable : « Autre… » permet d'écrire n'importe quel nom). */
export const VACCINE_NAMES: Record<string, string[]> = {
  dcat: ['Infanrix hexa', 'Vaxelis', 'Pediacel', 'Pentacel', 'Infanrix-IPV/Hib'],
  rota: ['Rotarix', 'RotaTeq'],
  pneumo: ['Vaxneuvance', 'Prevnar 20', 'Prevnar 13', 'Synflorix'],
  rro: ['Priorix-Tetra', 'ProQuad', 'Priorix', 'M-M-R II', 'Varivax III', 'Varilrix'],
  meningo: ['Menjugate', 'NeisVac-C', 'Nimenrix', 'Menveo', 'MenQuadfi', 'Bexsero'],
  hepab: ['Twinrix', 'Twinrix Junior'],
  hepa: ['Havrix', 'Vaqta', 'Avaxim'],
  hepb: ['Engerix-B', 'Recombivax HB'],
  vph: ['Gardasil 9'],
  vresp: ['Grippe (Flulaval Tetra)', 'Grippe (Fluzone)', 'Grippe (FluMist)', 'COVID-19 (Comirnaty)', 'COVID-19 (Spikevax)', 'VRS (Abrysvo)', 'VRS (Arexvy)'],
  zona: ['Shingrix'],
  tuberc: ['BCG'],
  rage: ['Imovax Rage', 'RabAvert'],
  immuno: ['Beyfortus (nirsévimab)', 'Synagis (palivizumab)', 'HBIg', 'Imogam Rage'],
  autres: [],
  voy: ['Typhim Vi', 'Vivotif', 'Ixiaro', 'Dukoral'],
  tct: ['Tubersol'],
}

export const DOSES = ['0,1 ml', '0,2 ml', '0,25 ml', '0,5 ml', '1 ml', '1,5 ml', '2 ml']
export const ROUTES = ['IM cuisse G', 'IM cuisse D', 'IM bras G', 'IM bras D', 'SC', 'ID', 'PO (bouche)', 'Intranasal']

/**
 * Calendrier régulier du Québec (fiche « Calendrier de vaccination pour les enfants », MSSS, juin 2025).
 * `m` = âge en mois ; les vaccins scolaires sont placés à un âge approximatif.
 */
export interface Visit {
  m: number
  label: string
  items: { sec: string; name: string }[]
  note?: string
}

export const SCHEDULE: Visit[] = [
  { m: 0, label: 'Naissance', items: [{ sec: 'immuno', name: 'VRS (anticorps)' }], note: 'en automne et en hiver' },
  { m: 2, label: '2 mois', items: [{ sec: 'dcat', name: 'DCaT-HB-VPI-Hib' }, { sec: 'pneumo', name: 'Pneumocoque' }, { sec: 'rota', name: 'Rotavirus' }] },
  { m: 4, label: '4 mois', items: [{ sec: 'dcat', name: 'DCaT-HB-VPI-Hib' }, { sec: 'pneumo', name: 'Pneumocoque' }, { sec: 'rota', name: 'Rotavirus' }] },
  { m: 12, label: '12 mois', items: [{ sec: 'dcat', name: 'DCaT-VPI-Hib (sans HB)' }, { sec: 'pneumo', name: 'Pneumocoque' }, { sec: 'rro', name: 'RRO-Var' }] },
  { m: 18, label: '18 mois', items: [{ sec: 'meningo', name: 'Méningocoque' }, { sec: 'rro', name: 'RRO-Var' }, { sec: 'hepab', name: 'Hépatite A-B' }] },
  { m: 54, label: '4 à 6 ans', items: [{ sec: 'dcat', name: 'DCaT-VPI' }] },
  { m: 114, label: '4ᵉ année du primaire', items: [{ sec: 'hepa', name: 'Hépatite A' }, { sec: 'vph', name: 'VPH' }], note: 'à l’école' },
  { m: 174, label: '3ᵉ année du secondaire', items: [{ sec: 'meningo', name: 'Méningocoque' }, { sec: 'dcat', name: 'dT (diphtérie-tétanos)' }], note: 'à l’école' },
]

/** Date d'une visite : date de naissance + m mois (même jour du mois, borné à la fin du mois). */
export const visitDate = (birth: string, m: number): string => {
  const [y, mo, d] = birth.split('-').map(Number)
  const t = new Date(y, mo - 1 + m, 1)
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()
  t.setDate(Math.min(d, last))
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

/** Nombre de doses notées (une ligne avec une date) par section du carnet. */
export const dosesBySection = (cells: Record<string, { v: string }>): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const [k, c] of Object.entries(cells)) {
    const m = /^vax\.([a-z]+)\.\d+\.date$/.exec(k)
    if (m && c.v) out[m[1]] = (out[m[1]] ?? 0) + 1
  }
  return out
}

/**
 * État de chaque visite : une visite est faite quand chaque section qu'elle contient a reçu au moins autant
 * de doses que le calendrier en prévoit jusque-là (inclus).
 */
export const visitStatus = (cells: Record<string, { v: string }>): { visit: Visit; done: boolean[] }[] => {
  const have = dosesBySection(cells)
  const used: Record<string, number> = {}
  return SCHEDULE.map((visit) => ({
    visit,
    done: visit.items.map((it) => {
      used[it.sec] = (used[it.sec] ?? 0) + 1
      return (have[it.sec] ?? 0) >= used[it.sec]
    }),
  }))
}

/** Clé d'une case de vaccin. */
export const vaxKey = (sec: string, row: number, col: Col) => `vax.${sec}.${row}.${col}`

/** Format du carnet papier : AAAA/MM/JJ. */
export const paperDate = (iso: string) => (iso ? iso.replace(/-/g, '/') : '')
