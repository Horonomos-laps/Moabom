import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dashboardData, schoolWeek } from './public/today.js'

test('lịch Hôm nay đổi tuần theo nửa đêm tại Hàn Quốc và giữ đúng khi sang năm', () => {
  const sunday = Date.parse('2026-12-27T14:59:00Z')
  const monday = Date.parse('2026-12-27T15:00:00Z')
  assert.equal(schoolWeek(sunday).today, '2026-12-27')
  assert.deepEqual(schoolWeek(monday), { today: '2026-12-28', days: [
    '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'
  ] })
  assert.deepEqual(schoolWeek(monday, -1).days, schoolWeek(sunday).days)
})

test('Hôm nay chỉ hiển thị bảng đã mở và bài chờ duyệt ở lớp đang hoạt động', () => {
  const classes = [{ id: 1, archived: false }, { id: 2, waiting: 3 }, { id: 3, waiting: 8, archived: true }]
  const boards = [{ slug: 'home', seen: 3 }, { slug: 'trash', seen: 2, trashed: true },
    { slug: 'new', seen: 1 }, { slug: 'never' }, { slug: 'old', seen: 1 }, { slug: 'older', seen: 1 }]
  const entries = [{ created: Date.parse('2026-12-27T14:00:00Z') }, { created: Date.parse('2026-12-27T15:00:00Z') }]
  const result = dashboardData({ classes, boards, entries })
  assert.deepEqual(result.waiting.map(cls => cls.id), [2])
  assert.deepEqual(result.recent.map(board => board.slug), ['home', 'new', 'old'])
  assert.deepEqual([...result.activeDates], ['2026-12-27', '2026-12-28'])
})
