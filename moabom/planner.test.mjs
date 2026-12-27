import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localizeDemo } from './public/demo-locale.js'
import { planItems, plannerStore } from './public/planner.js'

const memoryStorage = () => {
  const data = new Map()
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
}

test('kế hoạch cá nhân lưu qua lần mở lại và tách theo tài khoản', () => {
  const storage = memoryStorage()
  const open = name => plannerStore(name, () => storage)
  const user = open('an')
  user.save({ title: ' Đọc một chương ', date: '2027-01-04', classId: '3', note: ' Đọc trang 20 ' })
  user.save({ title: 'Viết ghi chú', date: '2027-01-02', classId: '', note: '' })
  const reopened = open('an')
  const [reading, note] = reopened.read()
  assert.equal(reading.title, 'Đọc một chương')
  assert.equal(reading.note, 'Đọc trang 20')
  assert.deepEqual(open('binh').read(), [])
  assert.deepEqual(planItems(reopened.read()).map(task => task.id), [note.id, reading.id])
  reopened.complete(note.id, true)
  assert.deepEqual(planItems(user.read(), { filter: 'done' }).map(task => task.id), [note.id])
  assert.deepEqual(planItems(user.read(), { classId: '3', days: ['2027-01-04'] }).map(task => task.id), [reading.id])
  reopened.save({ ...note, date: '2027-01-03' })
  assert.deepEqual(planItems(user.read(), { filter: 'done' }).map(task => task.date), ['2027-01-03'])
  user.remove(note.id)
  assert.deepEqual(reopened.read().map(task => task.id), [reading.id])
})

test('kế hoạch báo lỗi cho ngày không có thật và lưu trình duyệt bị chặn', () => {
  const valid = { title: 'Một việc', date: '2027-02-28', classId: '', note: '' }
  const storage = memoryStorage()
  const user = plannerStore('an', () => storage)
  assert.throws(() => user.save({ ...valid, date: '2027-02-29' }), /e_planDate/)
  assert.throws(() => user.save({ ...valid, title: ' ' }), /e_planTitle/)
  assert.deepEqual(user.read(), [])
  const blocked = plannerStore('an', () => ({ ...storage, setItem: () => { throw Error() } }))
  assert.throws(() => blocked.save(valid), /e_planStorage/)
  assert.deepEqual(user.read(), [])
})

test('demo đổi tên lớp, bảng và bài mẫu giữa Hàn và Việt, giữ nội dung người dùng nhập', () => {
  const vi = { class: { name: 'Lớp 10A1' }, board: { title: 'Góc sáng tạo', columns: ['Ý tưởng'] },
    posts: [
      { id: 1, author: 'hocsinh-mau', title: 'Mùi hương nhà em', lang: 'vi',
        body: 'Mỗi sáng em thức dậy với mùi canh tương đậu. Bà bảo mùi ấy có thể theo thuyền đi xa lắm.' },
      { id: 2, title: 'Bài em vừa viết', body: 'Nội dung mới', lang: 'vi' }
    ] }
  const ko = localizeDemo(vi, 'ko')
  assert.equal(ko.class.name, '10학년 A1반')
  assert.equal(ko.board.title, '창작 교실')
  assert.deepEqual(ko.board.columns, ['아이디어'])
  assert.equal(ko.posts[0].author, 'hocsinh-mau')
  assert.equal(ko.posts[0].lang, 'ko')
  assert.deepEqual(ko.posts[1], vi.posts[1])
  assert.deepEqual(localizeDemo(ko, 'vi'), vi)
})
