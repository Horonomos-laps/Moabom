const ZONE = 'Asia/Seoul'
const DAY = 86_400_000
const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const dayOf = date => dateKey.format(date)
const midnight = day => Date.parse(day + 'T00:00:00Z')
const nextDay = (day, step) => dayOf(midnight(day) + step * DAY)

export function schoolWeek(now = Date.now(), offset = 0) {
  const today = dayOf(now)
  const weekday = new Date(midnight(today)).getUTCDay()
  const monday = nextDay(today, offset * 7 - (weekday + 6) % 7)
  return { today, days: Array.from({ length: 7 }, (_, i) => nextDay(monday, i)) }
}

export function dashboardData({ classes, boards, entries }) {
  return {
    waiting: classes.filter(cls => !cls.archived && cls.waiting > 0),
    recent: boards.filter(board => board.seen && !board.trashed).slice(0, 3),
    entries,
    activeDates: new Set(entries.map(entry => dayOf(entry.created)))
  }
}

export function schoolDateLabel(locale, date, options) {
  return new Intl.DateTimeFormat(locale, { timeZone: ZONE, ...options }).format(date)
}

export function todayHeader({ el, t, ui, icon, glyphs }) {
  const date = schoolDateLabel(ui, Date.now(), { dateStyle: 'full' })
  return el('header', { className: 'today-intro' },
    el('div', { className: 'today-heading' }, el('p', { className: 'today-date' }, icon(glyphs.calendar), date),
      el('h1', {}, t('today'))),
    el('div', { className: 'row' },
      el('a', { className: 'btn today-tools-link', href: '/goc-hoc-tap' }, icon(glyphs.board), t('studyTools')),
      el('a', { className: 'btn main today-tools-link', href: '/on-tap' }, t('practiceTitle'), icon(glyphs.arrow))))
}

export function todayMetrics({ el, icon, ui, glyphs }, metrics) {
  const numbers = new Intl.NumberFormat(ui)
  return el('ul', { className: 'today-metrics' }, metrics.map(({ href, label, count, glyph, tone }) =>
    el('li', {}, el('a', { className: 'today-metric', href, 'data-tone': tone },
      el('span', { className: 'today-metric-icon' }, icon(glyph)),
      el('span', { className: 'today-metric-label' }, label),
      el('b', {}, numbers.format(count)),
      icon(glyphs.arrow)))))
}

function panel({ el }, title, body, link, modifier = '') {
  return el('section', { className: ('today-panel ' + modifier).trim(), id: modifier === 'today-review' ? 'can-duyet' : undefined }, el('div', { className: 'today-panel-head' },
    el('h2', {}, title), link), body)
}

export function resumeToday(context, { boards, failed, retry }) {
  const { el, icon, t, glyphs } = context
  const link = el('a', { className: 'today-panel-link', href: '/thu-vien' }, t('library'), icon(glyphs.arrow))
  const list = boards.length ? el('ul', { className: 'today-list' }, boards.map(board => el('li', {},
    el('a', { className: 'today-item', href: '/b/' + board.slug },
      el('span', { className: 'today-thumb ' + context.themeFor(board.color) }, icon(glyphs.board)),
      el('span', { className: 'today-item-text' }, el('strong', {}, board.title), el('small', {}, board.className)),
      icon(glyphs.arrow))))) : el('p', { className: 'today-empty' }, t('todayNoBoards'))
  return panel(context, t('todayResume'), failed ? failure(context, retry) : list, link, 'today-resume')
}

export function reviewToday(context, waiting) {
  if (!waiting.length) return null
  const { el, icon, t, glyphs } = context
  return panel(context, t('todayReview'), el('ul', { className: 'today-list' }, waiting.slice(0, 4).map(cls =>
    el('li', {}, el('a', { className: 'today-item', href: '/lop/' + cls.id },
      el('span', { className: 'today-mark today-mark-waiting' }, icon(glyphs.review)),
      el('span', { className: 'today-item-text' }, el('strong', {}, cls.name), el('small', {}, t('waiting', cls.waiting))),
      icon(glyphs.arrow))))),
  el('a', { className: 'today-panel-link', href: '#danh-sach' }, t('todayClasses'), icon(glyphs.arrow)), 'today-review')
}

function failure({ el, t }, retry) {
  return el('div', { className: 'today-empty' }, el('p', { role: 'status' }, t('todayLoadError')),
    el('button', { className: 'btn', type: 'button', onclick: retry }, t('todayRetry')))
}

export function activityToday(context, { entries, activeDates, failed, retry }) {
  const { el, t } = context
  const notesLink = el('a', { className: 'today-panel-link', href: '/cai-dat#notices' }, t('notifications'))
  if (failed) return panel(context, t('todayActivity'), failure(context, retry), notesLink, 'today-activity')
  const now = Date.now()
  let week = 0, selected = null
  const selector = el('div', { className: 'today-week' })
  const summary = el('div', { className: 'today-summary', 'aria-live': 'polite' })

  function render(focusKey) {
    const { today, days } = schoolWeek(now, week)
    const heading = week === 0 ? t('todayWeek') : t('todayWeekFrom', schoolDateLabel(context.ui, midnight(days[0]), {
      month: 'short', day: 'numeric'
    }))
    selector.replaceChildren(
      el('div', { className: 'today-week-toolbar' }, el('strong', {}, heading),
        arrow(context, 'prev', () => move(-1, 'prev')),
        arrow(context, 'next', () => move(1, 'next'), week === 0)),
      el('div', { className: 'today-days' }, days.map(day => {
        const date = midnight(day) + 12 * 60 * 60 * 1000
        const format = options => schoolDateLabel(context.ui, date, options)
        const active = activeDates.has(day), label = format({ dateStyle: 'full' })
        return el('button', {
          type: 'button', className: 'today-day', 'aria-label': active ? label + ' · ' + t('todayHasActivity') : label,
          'aria-pressed': String(selected === day), 'aria-current': day === today ? 'date' : undefined,
          'data-focus': day, 'data-activity': active,
          onclick: () => { selected = selected === day ? null : day; render(day) }
        }, el('span', {}, format({ weekday: 'short' })), el('b', {}, format({ day: 'numeric' })))
      })))
    const visible = entries.filter(entry => {
      const day = dayOf(entry.created)
      return selected ? day === selected : days.includes(day)
    }).slice(0, 4)
    summary.replaceChildren(...(visible.length ? [noticeList(context, visible)] :
      [el('p', { className: 'today-empty' }, t(selected ? 'todayNoActivityDay' : 'todayNoActivity'))]))
    if (focusKey) {
      const next = selector.querySelector('[data-focus="' + focusKey + '"]:not(:disabled)')
      ;(next || selector.querySelector('button:not(:disabled)'))?.focus()
    }
  }

  function move(by, focusKey) {
    week += by
    selected = null
    render(focusKey)
  }

  render()
  return panel(context, t('todayActivity'), [selector, summary], notesLink, 'today-activity')
}

function arrow({ el, icon, t, glyphs }, side, onClick, disabled = false) {
  return el('button', {
    className: 'today-step', type: 'button', onclick: onClick, disabled, 'data-focus': side,
    'aria-label': t(side === 'prev' ? 'todayPrevWeek' : 'todayNextWeek')
  }, icon(side === 'prev' ? glyphs.left : glyphs.right))
}

function noticeList({ el, icon, t, ui, glyphs }, items) {
  return el('ul', { className: 'today-list today-notices' }, items.map(entry => el('li', {},
    el('a', { href: '/b/' + entry.slug, className: 'today-item' },
      el('span', { className: 'today-mark' + (entry.read ? '' : ' today-unread') }, icon(glyphs.notice)),
      el('span', { className: 'today-item-text' }, el('strong', {}, t('notice_' + entry.kind)),
        el('small', {}, entry.title || entry.boardTitle)),
      el('small', { className: 'today-notice-date' }, schoolDateLabel(ui, entry.created, { month: 'numeric', day: 'numeric' }))))))
}
