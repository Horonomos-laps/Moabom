import { schoolDateLabel, schoolWeek } from './today.js'
import { calendarLessons, calendarLessonList } from './schedule.js'

export const plannerKey = name => 'moabom.planner.v1:' + encodeURIComponent(name)
const TASK_LIMIT = 300

function validDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '1900-01-01') return false
  const date = new Date(day + 'T12:00:00Z')
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === day
}

export function plannerStore(name, storage = () => localStorage) {
  const key = plannerKey(name)
  function read() {
    try {
      const raw = storage().getItem(key)
      if (raw === null) return []
      const list = JSON.parse(raw)
      if (!Array.isArray(list)) throw Error()
      return list
    } catch { throw Error('e_planStorage') }
  }
  function change(f) {
    const next = f(read())
    try { storage().setItem(key, JSON.stringify(next)) }
    catch { throw Error('e_planStorage') }
  }
  return {
    read,
    save({ id, title, date, classId, note }) {
      title = title.trim()
      if (!title || title.length > 100) throw Error('e_planTitle')
      if (!validDay(date)) throw Error('e_planDate')
      change(list => {
        const original = id && list.find(item => item.id === id)
        if (id && !original) throw Error('e_missing')
        if (!id && list.length >= TASK_LIMIT) throw Error('e_full')
        const task = { ...original, id: id || crypto.randomUUID(), title, date, classId, note: note.trim().slice(0, 500),
          done: original?.done ?? false }
        return original ? list.map(item => item.id === id ? task : item) : [...list, task]
      })
    },
    complete(id, done) { change(list => list.map(task => task.id === id ? { ...task, done } : task)) },
    remove(id) { change(list => list.filter(task => task.id !== id)) }
  }
}

export function planItems(tasks, { filter = 'all', classId = '', days } = {}) {
  return tasks.filter(task => (!days || days.includes(task.date)) && (!classId || task.classId === classId)
    && (filter === 'all' || task.done === (filter === 'done')))
    .sort((a, b) => Number(a.done) - Number(b.done) || a.date.localeCompare(b.date))
}

const asDate = day => new Date(day + 'T12:00:00Z')
const fmtDay = (ui, day, options) => schoolDateLabel(ui, asDate(day), options)
const weekOf = day => Math.floor((asDate(day) - asDate(schoolWeek().days[0])) / (7 * 86_400_000))

function taskList(context, tasks, classes, edit, update, today) {
  const { el, t, icon, glyphs, ui } = context
  return el('ul', { className: 'plan-list' }, tasks.map(task => {
    const overdue = !task.done && task.date < today
    const className = task.classId && (classes.get(task.classId) || t('planUnavailableClass'))
    return el('li', { className: 'plan-row', 'data-task': task.id },
      el('button', {
        type: 'button', className: 'plan-check', 'aria-pressed': String(task.done),
        'aria-label': t(task.done ? 'planUndoFor' : 'planDoneFor', task.title),
        onclick: () => update(task), 'data-focus-key': task.id
      }, task.done && icon(glyphs.check)),
      el('div', { className: 'plan-task' }, el('strong', { dir: 'auto' }, task.title),
        el('p', { className: overdue ? 'plan-overdue' : '' }, className && [className, ' · '],
          el('time', { dateTime: task.date }, fmtDay(ui, task.date, { dateStyle: 'medium' })),
          overdue && [' · ', t('planOverdue')]),
        task.note && el('p', { className: 'plan-note', dir: 'auto' }, task.note)),
      el('button', { type: 'button', className: 'btn plan-edit', onclick: () => edit(task) }, t('planEdit')))
  }))
}

function weekPicker(context, selection) {
  const { el, t, icon, ui, glyphs } = context
  const { week, selected, mark, move, choose } = selection
  const today = schoolWeek()
  const days = schoolWeek(Date.now(), week).days
  const heading = fmtDay(ui, days[0], { dateStyle: 'medium' }) + ' – ' + fmtDay(ui, days[6], { dateStyle: 'medium' })
  return el('div', { className: 'plan-week' },
    el('div', { className: 'plan-week-toolbar' }, el('strong', {}, heading),
      el('div', { className: 'row' }, el('button', { type: 'button', className: 'btn', 'data-focus-key': 'today', onclick: () => move(0, 'today') }, t('today')),
        ...[-1, 1].map(step => el('button', { type: 'button', className: 'btn plan-arrow',
          'aria-label': t(step < 0 ? 'todayPrevWeek' : 'todayNextWeek'), 'data-focus-key': 'week' + step,
          onclick: () => move(week + step, 'week' + step)
        }, icon(step < 0 ? glyphs.left : glyphs.right))))),
    el('div', { className: 'today-days' }, days.map(day => {
      const label = fmtDay(ui, day, { dateStyle: 'full' })
      return el('button', { type: 'button', className: 'today-day', 'aria-current': day === today.today ? 'date' : undefined,
        'aria-pressed': String(day === selected), 'data-activity': mark.has(day), 'data-focus-key': day,
        'aria-label': mark.has(day) ? label + ' · ' + t('planTasks') : label,
        onclick: () => choose(day)
      }, el('span', {}, fmtDay(ui, day, { weekday: 'short' })), el('b', {}, fmtDay(ui, day, { day: 'numeric' })))
    })))
}

export function plannerView(context, { plan, classes, calendar, lessons = [] }) {
  const { el, t, ui, action, ask, form, field, selectField, report, glyphs } = context
  const root = el('div', { className: 'plan-view' })
  const classNames = new Map(classes.map(cls => [String(cls.id), cls.name]))
  const today = schoolWeek().today
  let filter = 'all', classId = '', week = 0, selected = null
  const formFor = (task = {}) => {
    const editing = !!task.id
    const classOptions = [...classNames]
    if (task.classId && !classNames.has(task.classId)) classOptions.push([task.classId, t('planUnavailableClass')])
    form(t(editing ? 'planEdit' : 'planAdd'), [
      field(t('planTitle'), el('input', { className: 'field', name: 'title', value: task.title ?? '', maxLength: 100, required: true })),
      field(t('planDate'), el('input', { className: 'field', type: 'date', name: 'date', value: task.date ?? selected ?? today, required: true })),
      field(t('className'), selectField('classId', [['', t('planPersonal')], ...classOptions], task.classId ?? classId)),
      field(t('planNote'), el('textarea', { className: 'field', name: 'note', value: task.note ?? '', maxLength: 500 }))
    ], t('save'), values => {
      const date = values.get('date'), taskClass = values.get('classId')
      plan.save({ id: task.id, title: values.get('title'), date, classId: taskClass, note: values.get('note') })
      if (classId && classId !== taskClass) classId = ''
      if (!editing && filter === 'done') filter = 'open'
      if (calendar) { week = weekOf(date); selected = date }
      render()
    }, editing ? dialog => action(t('planDelete'), () =>
      ask(t('planDeleteAsk', task.title), t('planDelete'), () => {
        plan.remove(task.id)
        dialog().close()
        render()
      }), 'bad') : undefined)
  }

  function render(focusKey) {
    let pending
    try { pending = plan.read() }
    catch (err) { root.replaceChildren(el('p', { className: 'error', role: 'alert' }, t(err.message))); return }
    const weekDays = calendar ? schoolWeek(Date.now(), week).days : null
    const period = selected ? [selected] : weekDays
    const visible = planItems(pending, { filter, classId, days: period })
    const heading = calendar && selected ? fmtDay(ui, selected, { dateStyle: 'full' }) : t(calendar ? 'planThisWeek' : 'planTasks')
    const marked = new Set(planItems(pending, { filter, classId }).map(task => task.date))
    if (calendar) for (const lesson of calendarLessons(lessons, weekDays, null, classId)) marked.add(lesson.date)
    const lessonList = calendar && calendarLessonList(context, calendarLessons(lessons, weekDays, selected, classId))
    root.replaceChildren(
      el('div', { className: 'plan-toolbar' }, el('div', { className: 'plan-filters', role: 'group', 'aria-label': t('planFilterLabel') },
        ['all', 'open', 'done'].map(key => el('button', { type: 'button', className: 'btn',
          'aria-pressed': String(key === filter), 'data-focus-key': key,
          onclick: () => { filter = key; render(key) }
        }, t('planFilter_' + key)))),
      classNames.size ? selectField('classFilter', [['', t('planAllClasses')], ...classNames], classId, {
        'aria-label': t('className'), 'data-focus-key': 'classFilter',
        onchange: event => { classId = event.target.value; render('classFilter') }
      }) : null, action(t('planAdd'), () => formFor(), 'main', glyphs.plus)),
      ...(calendar ? [weekPicker(context, { week, selected, mark: marked,
        move: (offset, key) => { week = offset; selected = null; render(key) },
        choose: day => { selected = selected === day ? null : day; render(day) } })] : []),
      ...(lessonList ? [lessonList] : []),
      el('section', { className: 'plan-results', 'aria-label': calendar ? undefined : heading }, calendar && el('h2', {}, heading),
        visible.length ? taskList(context, visible, classNames, formFor, task => {
          try { plan.complete(task.id, !task.done); render(task.id) } catch (error) { report(error) }
        }, today) : el('p', { className: 'today-empty' }, t(calendar ? 'planEmptyWeek' : 'planEmpty'))))
    const controls = [...root.querySelectorAll('[data-focus-key]')]
    if (focusKey) (controls.find(control => control.dataset.focusKey === focusKey) || controls[0])?.focus()
  }

  render()
  return root
}

export function openPlansFor(name) {
  try { return planItems(plannerStore(name).read(), { filter: 'open' }) }
  catch { return null }
}

export function planToday({ el, t, ui }, openTasks) {
  if (!openTasks) return null
  const items = openTasks.slice(0, 3)
  return el('section', { className: 'today-panel plan-quick' },
    el('div', { className: 'today-panel-head' }, el('h2', {}, t('planTasks')),
      el('a', { className: 'today-panel-link', href: '/ke-hoach' }, t(items.length ? 'planOpen' : 'planAdd'))),
    items.length ? el('ul', { className: 'today-list' }, items.map(task => el('li', {},
      el('a', { href: '/ke-hoach', className: 'today-item' },
        el('strong', { className: 'today-item-text', dir: 'auto' }, task.title),
        el('time', { className: 'today-notice-date', dateTime: task.date }, fmtDay(ui, task.date, { month: 'short', day: 'numeric' }))))))
      : el('p', { className: 'today-empty' }, t('planEmpty')))
}
