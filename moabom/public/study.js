import { schoolDateLabel } from './today.js'

const studyKey = (name, part) => 'moabom.study.v1:' + encodeURIComponent(name) + ':' + part
function localPart(name, part, defaultValue, useStorage) {
  const key = studyKey(name, part)
  return {
    read() {
      try {
        const raw = useStorage().getItem(key)
        return raw === null ? defaultValue : JSON.parse(raw)
      } catch { throw Error('e_studyStorage') }
    },
    write(value) {
      try { useStorage().setItem(key, JSON.stringify(value)) }
      catch { throw Error('e_studyStorage') }
    }
  }
}

export function notebook(name, useStorage = () => localStorage) {
  const data = localPart(name, 'notes', [], useStorage)
  const read = () => {
    const notes = data.read()
    if (!Array.isArray(notes)) throw Error('e_studyStorage')
    return notes
  }
  return {
    read,
    save({ id, title, body, classId }) {
      title = title.trim()
      body = body.trim()
      if (!title || title.length > 100 || !body || body.length > 4000) throw Error('e_studyNote')
      const notes = read()
      const old = id && notes.find(note => note.id === id)
      if (id && !old) throw Error('e_missing')
      if (!id && notes.length >= 200) throw Error('e_full')
      const note = { id: id || crypto.randomUUID(), title, body, classId, pinned: old?.pinned ?? false, updated: Date.now() }
      data.write(old ? notes.map(item => item.id === id ? note : item) : [note, ...notes])
    },
    pin(id) { data.write(read().map(note => note.id === id ? { ...note, pinned: !note.pinned } : note)) },
    remove(id) { data.write(read().filter(note => note.id !== id)) }
  }
}

export function searchNotes(notes, query, classId) {
  const term = query.trim().normalize('NFC').toLowerCase()
  return notes.filter(note => (!classId || (classId === 'personal' ? !note.classId : classId === note.classId)) &&
    (note.title + ' ' + note.body).normalize('NFC').toLowerCase().includes(term))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated)
}

const MINUTE = 60_000
const setupTimer = (minutes = 25, mode = 'focus') => ({
  minutes, mode, remaining: (mode === 'focus' ? minutes : 5) * MINUTE, end: null, finished: false
})
export const timerLeft = (timer, now = Date.now()) => timer.end === null ? timer.remaining : Math.max(0, timer.end - now)

export function timerChange(timer, action, now = Date.now()) {
  const left = timerLeft(timer, now)
  if (action === 'reset') return setupTimer(timer.minutes, timer.mode)
  if (action === 'break' || action === 'focus') return setupTimer(timer.minutes, action)
  if ([15, 25, 45].includes(action) && timer.end === null) return setupTimer(action, timer.mode)
  if (timer.end !== null && left === 0) return { ...timer, remaining: 0, end: null, finished: true }
  if (action === 'pause' && timer.end !== null) return { ...timer, remaining: left, end: null }
  if (action === 'start' && timer.end === null && left > 0) return { ...timer, end: now + left, finished: false }
  return timer
}

function timerView(context, name) {
  const { el, t, action, selectField, report } = context
  const data = localPart(name, 'timer', setupTimer(), () => localStorage)
  const section = el('section', { className: 'study-panel focus-panel' }, el('h2', {}, t('studyFocus')))
  let timer
  try {
    const saved = data.read()
    if (!saved || !['focus', 'break'].includes(saved.mode) || ![15, 25, 45].includes(saved.minutes) ||
        !Number.isFinite(saved.remaining) || saved.remaining < 0 || (saved.end !== null && !Number.isFinite(saved.end))) throw Error('e_studyStorage')
    timer = timerChange(saved, 'tick')
    if (timer !== saved) data.write(timer)
  } catch (err) {
    section.append(el('p', { className: 'error', role: 'alert' }, t(err.message)))
    return section
  }
  const display = el('output', { className: 'timer-count', 'aria-live': 'off', 'aria-label': t('studyRemaining') })
  const progress = el('progress', { className: 'timer-progress', 'aria-label': t('studyRemaining'), max: 100, value: 100 })
  const status = el('p', { className: 'timer-status', role: 'status' })
  const controls = el('div', { className: 'timer-controls' })
  const buttonLabels = { focus: 'studyFocusRound', break: 'studyBreakRound', reset: 'studyReset' }

  function tick() {
    const next = timerChange(timer, 'tick')
    if (next !== timer) {
      timer = next
      try { data.write(next) } catch (error) { report(error) }
      render()
    }
    const total = Math.ceil(timerLeft(timer) / 1000)
    display.value = String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0')
    progress.value = 100 * timerLeft(timer) / setupTimer(timer.minutes, timer.mode).remaining
  }

  function change(value, key) {
    const next = timerChange(timer, value)
    try { data.write(next); timer = next; render(key); tick() } catch (error) { report(error) }
  }

  function render(focusKey) {
    const start = timer.end === null
    controls.replaceChildren(el('div', { className: 'plan-filters', role: 'group', 'aria-label': t('studyFocus') },
      ['focus', 'break'].map(mode => el('button', { type: 'button', className: 'btn', 'aria-pressed': String(timer.mode === mode),
        'data-action': mode, onclick: () => change(mode, mode) }, t(buttonLabels[mode])))),
    el('div', { className: 'row' }, el('button', { type: 'button', className: 'btn main', disabled: timer.finished,
      'data-action': 'toggle', onclick: () => change(start ? 'start' : 'pause', 'toggle') }, t(start ? 'studyStartTimer' : 'studyPause')),
    action(t(buttonLabels.reset), () => change('reset', 'toggle')),
    timer.mode === 'focus' && selectField('timerMinutes', [15, 25, 45].map(n => [n, t('studyMinutes', n)]), timer.minutes, {
      disabled: !start, 'aria-label': t('studyDuration'), 'data-action': 'duration', onchange: event => change(+event.target.value, 'duration')
    })))
    status.textContent = timer.finished ? t('studyRoundDone') : ''
    if (focusKey) controls.querySelector('[data-action="' + focusKey + '"]')?.focus()
  }
  render()
  tick()
  section.append(display, progress, status, controls)
  const loop = setInterval(() => section.isConnected ? tick() : clearInterval(loop), 250)
  return section
}

function notesView(context, name, classes) {
  const { el, ui, t, action, ask, form, field, selectField, report, glyphs } = context
  const notes = notebook(name), classNames = new Map(classes.map(cls => [String(cls.id), cls.name]))
  const list = el('ul', { className: 'study-note-list' })
  const empty = el('p', { className: 'today-empty', role: 'status' }, t('studyNotesEmpty'))
  const find = el('input', { className: 'field', type: 'search', placeholder: t('studyFindNote'), 'aria-label': t('studyFindNote'), oninput: render })
  const filter = selectField('noteClass', [['', t('studyAllNotes')], ['personal', t('studyPersonalNote')], ...classNames], '', {
    'aria-label': t('studyNotes'), onchange: render
  })

  function edit(note = {}) {
    const options = [['', t('studyPersonalNote')], ...classNames]
    if (note.classId && !classNames.has(note.classId)) options.push([note.classId, t('planUnavailableClass')])
    form(t(note.id ? 'planEdit' : 'studyAddNote'), [
      field(t('studyNoteTitle'), el('input', { className: 'field', name: 'title', maxLength: 100, value: note.title ?? '' })),
      field(t('className'), selectField('classId', options, note.classId ?? (filter.value === 'personal' ? '' : filter.value))),
      field(t('studyNoteBody'), el('textarea', { className: 'field tall', name: 'body', maxLength: 4000, value: note.body ?? '' }))
    ], t('save'), values => {
      notes.save({ id: note.id, ...Object.fromEntries(values) })
      if (filter.value && filter.value !== (values.get('classId') || 'personal')) filter.value = ''
      find.value = ''
      render()
    })
  }

  function render() {
    try {
      const visible = searchNotes(notes.read(), find.value, filter.value)
      empty.hidden = !!visible.length
      empty.textContent = t('studyNotesEmpty')
      list.replaceChildren(...visible.map(note => el('li', { className: 'study-note' },
        el('div', { className: 'study-note-head' },
          el('div', {}, el('strong', { dir: 'auto' }, note.title),
            el('small', {}, [classNames.get(note.classId),
              schoolDateLabel(ui, note.updated, { dateStyle: 'medium' })].filter(Boolean).join(' · '))),
          note.pinned && el('span', { className: 'tag' }, t('studyPinned'))),
        el('p', { dir: 'auto' }, note.body),
        el('div', { className: 'row' }, action(t('planEdit'), () => edit(note)),
          action(t(note.pinned ? 'studyUnpin' : 'studyPin'), () => {
            try { notes.pin(note.id); render() } catch (error) { report(error) }
          }),
          action(t('studyDeleteNote'), () => ask(t('studyDeleteNoteAsk', note.title), t('studyDeleteNote'), () => {
            notes.remove(note.id)
            render()
          }))))))
    } catch (error) { list.replaceChildren(); empty.hidden = false; empty.textContent = t(error.message) }
  }

  render()
  return el('section', { className: 'study-panel' }, el('div', { className: 'today-panel-head' },
    el('h2', {}, t('studyNotes')), action(t('studyAddNote'), () => edit(), 'main', glyphs.plus)),
    el('div', { className: 'study-search' }, find, filter), empty, list)
}

export function studyView(context, data) {
  const name = data.user.name
  return context.el('div', { className: 'study-layout' }, notesView(context, name, data.classes.filter(cls => !cls.archived)),
    timerView(context, name))
}
