const clock = /^([01]\d|2[0-3]):[0-5]\d$/

export function lessonInput(body) {
  const { day, start, end, title, room = '' } = body
  if (!Number.isInteger(day) || day < 0 || day > 6 ||
      typeof start !== 'string' || !clock.test(start) || typeof end !== 'string' || !clock.test(end) || start >= end ||
      typeof title !== 'string' || !title.trim() || title.trim().length > 100 ||
      typeof room !== 'string' || room.trim().length > 60) return null
  return { day, start, end, title: title.trim(), room: room.trim() }
}

export function timetableFor(store, user, schoolAccess) {
  return store.all(`SELECT l.id, l.class AS classId, c.name AS className, l.day, l.start, l.end, l.title, l.room
    FROM class_lessons l JOIN classes c ON c.id = l.class
    WHERE NOT c.archived AND (? OR EXISTS (SELECT 1 FROM members m WHERE m.class = c.id AND m.user = ?)
      OR (? AND EXISTS (SELECT 1 FROM class_instructors i WHERE i.class = c.id AND i.teacher = ?)))
    ORDER BY l.day, l.start, l.id`, Number(schoolAccess), user.name, Number(user.role === 'gv'), user.name)
}

export function saveLesson(store, cls, lesson, id = 0) {
  const { day, start, end, title, room } = lesson
  return store.transaction(() => {
    if (id && !store.get('SELECT 1 FROM class_lessons WHERE class = ? AND id = ?', cls, id))
      return { error: 'e_missing' }
    if (!id && store.get('SELECT count(*) AS total FROM class_lessons WHERE class = ?', cls).total >= 70)
      return { error: 'e_full' }
    if (store.get(`SELECT 1 FROM class_lessons WHERE class = ? AND day = ? AND id <> ?
      AND start < ? AND end > ?`, cls, day, id, end, start)) return { error: 'e_lessonOverlap' }
    if (id) {
      store.run('UPDATE class_lessons SET day = ?, start = ?, end = ?, title = ?, room = ? WHERE class = ? AND id = ?',
        day, start, end, title, room, cls, id)
      return { id }
    }
    const { lastInsertRowid } = store.run(`INSERT INTO class_lessons (class, day, start, end, title, room)
      VALUES (?, ?, ?, ?, ?, ?)`, cls, day, start, end, title, room)
    return { id: Number(lastInsertRowid) }
  })
}
