import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calendarLessons, upcomingLesson } from './public/schedule.js'
import { notebook, searchNotes, timerChange, timerLeft } from './public/study.js'
import { schoolWeek } from './public/today.js'

test('tiết học xuất hiện đúng ngày, qua cuối tuần và theo giờ Hàn Quốc', () => {
  const now = Date.parse('2026-12-27T15:05:00Z')
  const lessons = [
    { id: 1, classId: 8, day: 0, start: '00:00' },
    { id: 2, classId: 8, day: 0, start: '09:00' },
    { id: 3, classId: 9, day: 3, start: '10:00' }
  ]
  assert.equal(upcomingLesson(lessons, now).id, 2)
  assert.equal(upcomingLesson([lessons[0]], now).gap, 7)
  const dates = schoolWeek(now, 1).days
  assert.deepEqual(calendarLessons(lessons, dates, null, '9').map(lesson => lesson.date), ['2027-01-07'])
  assert.equal(calendarLessons(lessons, dates, dates[2], '').length, 0)
})

test('ghi chú lưu theo tài khoản, ghim, tìm theo lớp, sửa và xóa', () => {
  const memory = new Map()
  const storage = () => ({ getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) })
  const notes = notebook('an', storage)
  const record = { classId: '10', title: '생물', body: 'Thực vật' }
  notes.save(record)
  const [{ id }] = notes.read()
  notes.pin(id)
  notes.save({ ...record, id, body: 'Thực vật ra hoa' })
  notes.save({ classId: '11', title: 'Đọc sách', body: 'Sách về thực vật' })
  notes.save({ classId: '', title: 'Tự học', body: 'Ôn từ mới' })
  assert.deepEqual(searchNotes(notes.read(), 'THỰC VẬT', '10').map(note => note.id), [id])
  assert.deepEqual(searchNotes(notes.read(), '', 'personal').map(note => note.title), ['Tự học'])
  assert.equal(searchNotes(notes.read(), '', '')[0].pinned, true)
  assert.deepEqual(notebook('binh', storage).read(), [])
  notes.remove(id)
  assert.equal(notes.read().length, 2)
})

test('đồng hồ tập trung giữ thời gian theo mốc tuyệt đối, tạm dừng rồi chuyển sang nghỉ', () => {
  const initial = { minutes: 25, mode: 'focus', remaining: 1_500_000, end: null, finished: false }
  const running = timerChange(initial, 'start', 1_000)
  const paused = timerChange(running, 'pause', 151_000)
  assert.equal(timerLeft(paused, 300_000), 1_350_000)
  const resumed = timerChange(paused, 'start', 300_000)
  assert.equal(timerLeft(resumed, 400_000), 1_250_000)
  const done = timerChange(resumed, 'tick', 2_000_000)
  assert.equal(done.finished, true)
  assert.equal(timerLeft(done), 0)
  assert.equal(timerLeft(timerChange(done, 'break')), 300_000)
})
