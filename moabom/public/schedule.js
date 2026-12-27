import { schoolDateLabel, schoolWeek } from './today.js'

const dateOf = day => Date.parse(day + 'T12:00:00Z')
export const weekdayName = (ui, day) => schoolDateLabel(ui, dateOf(schoolWeek().days[day]), { weekday: 'long' })

export function upcomingLesson(lessons, now = Date.now()) {
  const { today, days } = schoolWeek(now)
  const weekday = days.indexOf(today)
  const time = schoolDateLabel('en-GB', now, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return lessons.map(lesson => {
    const gap = (lesson.day - weekday + 7) % 7
    return { ...lesson, gap: gap === 0 && lesson.start < time ? 7 : gap }
  }).sort((a, b) => a.gap - b.gap || a.start.localeCompare(b.start))[0] ?? null
}

export function calendarLessons(lessons, days, selected, classId) {
  return lessons.flatMap(lesson => {
    const date = days[lesson.day]
    return (!selected || date === selected) && (!classId || String(lesson.classId) === classId) ? [{ ...lesson, date }] : []
  }).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
}

function lessonText({ el }, lesson) {
  return el('div', { className: 'lesson-text' }, el('strong', { dir: 'auto' }, lesson.title),
    el('small', { dir: 'auto' }, [lesson.className, lesson.room].filter(Boolean).join(' · ')))
}

function lessonClock({ el }, lesson) {
  return el('span', { className: 'lesson-clock', dir: 'ltr' },
    lesson.start, el('span', {}, '–', lesson.end))
}

export function calendarLessonList(context, items) {
  const { el, ui, t } = context
  if (!items.length) return null
  return el('section', { className: 'calendar-lessons' },
    el('h2', {}, t('studyLessons')),
    el('ul', { className: 'lesson-list' }, items.map(lesson => el('li', {},
      el('span', { className: 'lesson-date' }, schoolDateLabel(ui, dateOf(lesson.date), { weekday: 'short', month: 'numeric', day: 'numeric' })),
      lessonClock(context, lesson), lessonText(context, lesson)))))
}

export function nextLessonToday(context, lessons) {
  const { el, icon, glyphs, t, ui } = context
  const next = upcomingLesson(lessons)
  const nextDate = next && dateOf(schoolWeek().today) + next.gap * 86_400_000
  return el('section', { className: 'lesson-spotlight' },
    el('div', { className: 'lesson-spotlight-top' }, el('h2', {}, icon(glyphs.calendar), t('studyNextLesson')),
      el('a', { className: 'lesson-spotlight-link', href: '/thoi-khoa-bieu' }, t('studySchedule'), icon(glyphs.arrow))),
    next ? el('div', { className: 'lesson-spotlight-body' },
      el('div', { className: 'lesson-spotlight-subject' }, lessonText(context, next),
        el('span', { className: 'lesson-spotlight-date' }, next.gap === 0 ? t('today') : schoolDateLabel(ui, nextDate, {
          weekday: 'long', month: 'short', day: 'numeric'
        }))),
      lessonClock(context, next)) : el('p', { className: 'lesson-spotlight-empty' }, t('studyNoLessons')))
}

export function scheduleView(context, initial, selectedClass) {
  const { el, ui, t, form, ask, action, field, selectField, call, glyphs } = context
  let data = initial
  let classId = initial.classes.some(cls => !cls.archived && String(cls.id) === selectedClass) ? selectedClass : ''
  const root = el('div', { className: 'schedule-view' })
  const available = () => data.classes.filter(cls => !cls.archived)
  const editable = () => available().filter(cls => cls.students !== undefined)
  const refresh = async () => { data = await call('GET', '/home'); render() }

  function edit(lesson = {}) {
    const options = lesson.id ? [[lesson.classId, lesson.className]] : editable().map(cls => [cls.id, cls.name])
    const week = schoolWeek()
    const defaults = [options.find(([id]) => String(id) === classId)?.[0], options[0]?.[0]]
    const path = cls => '/classes/' + cls + '/lessons' + (lesson.id ? '/' + lesson.id : '')
    form(t(lesson.id ? 'studyEditLesson' : 'studyAddLesson'), [
      field(t('className'), selectField('classId', options, lesson.classId ?? defaults.find(Boolean))),
      field(t('studyWeekday'), selectField('day', week.days.map((_, i) => [i, weekdayName(ui, i)]), lesson.day ?? week.days.indexOf(week.today))),
      field(t('studySubject'), el('input', { className: 'field', name: 'title', maxLength: 100, value: lesson.title ?? '' })),
      el('div', { className: 'schedule-hours' },
        field(t('studyStart'), el('input', { className: 'field', name: 'start', type: 'time', value: lesson.start ?? '09:00' })),
        field(t('studyEnd'), el('input', { className: 'field', name: 'end', type: 'time', value: lesson.end ?? '09:45' }))),
      field(t('studyRoom'), el('input', { className: 'field', name: 'room', maxLength: 60, value: lesson.room ?? '' }))
    ], t('save'), async values => {
      const body = Object.fromEntries(values)
      body.day = Number(body.day)
      await call(lesson.id ? 'PUT' : 'POST', path(body.classId), body)
      if (classId && classId !== body.classId) classId = ''
      await refresh()
    }, lesson.id ? dialog => action(t('studyDeleteLesson'), () =>
      ask(t('studyDeleteLessonAsk', lesson.title), t('studyDeleteLesson'), async () => {
        await call('DELETE', path(lesson.classId))
        dialog().close()
        await refresh()
      }), 'bad') : undefined)
  }

  function render() {
    const slots = data.lessons.filter(lesson => !classId || String(lesson.classId) === classId)
    root.replaceChildren(el('div', { className: 'plan-toolbar' },
      available().length > 0 && selectField('scheduleClass', [['', t('studyAllClasses')], ...available().map(cls => [cls.id, cls.name])], classId, {
        'aria-label': t('className'), onchange: event => { classId = event.target.value; render(); root.querySelector('select')?.focus() }
      }),
      editable().length > 0 && action(t('studyAddLesson'), () => edit(), 'main', glyphs.plus)),
    ...Array.from({ length: 7 }, (_, day) => {
      const lessons = slots.filter(lesson => lesson.day === day)
      if (!lessons.length) return null
      return el('section', { className: 'schedule-day' }, el('h2', {}, weekdayName(ui, day)),
        el('ul', { className: 'lesson-list' }, lessons.map(lesson => el('li', {},
          lessonClock(context, lesson), lessonText(context, lesson),
          editable().some(cls => cls.id === lesson.classId) && action(t('planEdit'), () => edit(lesson))))))
    }).filter(Boolean),
    ...(slots.length ? [] : [el('p', { className: 'today-empty' }, t('studyNoLessons'))]))
  }

  render()
  return root
}
