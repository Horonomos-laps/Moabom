// Dữ liệu chỉ dùng để xem thử trên máy này.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from './server.mjs'
import { offerClass } from './access.mjs'
import { notify } from './account.mjs'
import { saveLesson } from './timetable.mjs'
import { easyPassword, setUser } from './store.mjs'

const dir = mkdtempSync(join(tmpdir(), 'moabom-'))
const demo = { board: 'goc-sang-tao', users: { gv: 'giaovien-mau', hs: 'hocsinh-mau' } }
const { server, store } = createApp({ dataDir: dir, demo })
for (const [role, name] of Object.entries(demo.users)) await setUser(store, name, role, easyPassword())
store.run('INSERT INTO profiles (user, name) VALUES (?, ?), (?, ?)', demo.users.gv, 'Giáo viên mẫu', demo.users.hs, 'Học sinh mẫu')

const now = Date.now()
const classNames = ['Lớp 9B', 'Lớp 10A2', 'Lớp 10A1']
const [b9, a2, a1] = classNames.map(name => store.run('INSERT INTO classes (name, created) VALUES (?, ?)', name, now).lastInsertRowid)
for (const id of [b9, a2, a1]) store.run('INSERT INTO class_instructors VALUES (?, ?, 1)', id, demo.users.gv)
saveLesson(store, a1, { day: 0, start: '09:00', end: '09:45', title: 'Thảo luận ý tưởng', room: 'Phòng 101' })
saveLesson(store, b9, { day: 2, start: '10:00', end: '10:45', title: 'Giờ đọc sách', room: 'Thư viện' })
store.run('INSERT INTO class_news (class, title, body, pinned, created) VALUES (?, ?, ?, 1, ?)', a1,
  'Mang sách cho buổi đọc chung', 'Thứ Hai, mỗi bạn mang một cuốn sách yêu thích để giới thiệu với lớp.', now)
offerClass(store, a2, demo.users.hs, demo.users.gv)
store.run('INSERT INTO members VALUES (?, ?), (?, ?)', a1, demo.users.hs, b9, demo.users.hs)

const addBoard = 'INSERT INTO boards (class, public, slug, title, about, color, columns, review, open, comments, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)'
store.run(addBoard, b9, 0, 'du-an-doc-sach', 'Dự án đọc sách', 'Chia sẻ một cuốn sách và lý do em chọn nó.', 'la', '[]', 1, now)
store.run(addBoard, a2, 0, 'mon-an-nha-em', 'Món ăn nhà em', 'Giới thiệu một món ăn và câu chuyện phía sau.', 'hong', '["Bữa sáng","Ngày Tết","Món em tự nấu"]', 1, now)
store.run(addBoard, a1, 0, 'cau-hoi-tuan-nay', 'Câu hỏi tuần này', 'Đăng câu hỏi em muốn cả lớp cùng giải đáp.', 'suong', '[]', 1, now)
const { lastInsertRowid: board } = store.run(addBoard, a1, 1, demo.board, 'Góc sáng tạo', 'Đăng một ý tưởng, kể một câu chuyện hoặc chia sẻ bài làm em muốn các bạn đọc.', 'tim', '["Ý tưởng","Câu chuyện","Bài làm"]', 1, now)
store.run('INSERT INTO board_shelf (board, creator) SELECT id, ? FROM boards', demo.users.gv)
for (const user of Object.values(demo.users)) store.run('INSERT INTO board_visits (user, board, seen) VALUES (?, ?, ?)', user, board, now)
const readingBoard = store.get('SELECT id FROM boards WHERE slug = ?', 'du-an-doc-sach').id
for (const user of Object.values(demo.users)) store.run('INSERT INTO board_visits (user, board, seen) VALUES (?, ?, ?)', user, readingBoard, now - 3600000)
const samples = [
  ['Một cuốn sổ cho những ý tưởng nhỏ', 'Mỗi bạn ghi lại một điều thú vị mình quan sát được trong tuần. Thứ Sáu, chúng ta chọn một ý tưởng để làm cùng nhau.', 'Mây Nhỏ', 'vi', 0, 1, 0],
  ['Mùi hương nhà em', 'Mỗi sáng em thức dậy với mùi canh tương đậu. Bà bảo mùi ấy có thể theo thuyền đi xa lắm.', 'Bồ Công Anh', 'vi', 1, 1, 1],
  ['Tấm áp phích cho vườn trường', 'Em vẽ một khu vườn nhỏ có rau thơm, có hoa và một chỗ để cả lớp ngồi đọc sách.', 'Chim Sẻ', 'vi', 2, 1, 2],
  ['Góc đọc sách trong lớp', 'Em muốn mỗi tuần có một bạn chọn truyện hay để chia sẻ cùng lớp. Mình có thể bắt đầu từ những cuốn đang có.', 'Hạt Mưa', 'vi', 3, 1, 0],
  ['Con mèo đợi trăng', 'Mỗi tối, con mèo mướp lại trèo lên mái ngói và đợi trăng. Nó tin rằng trăng là một chiếc bát sữa.', 'Sao Nhỏ', 'vi', 0, 1, 1],
  ['Cây lớn lên thế nào?', 'Em vẽ lại các giai đoạn từ khi hạt nảy mầm đến khi có hai chiếc lá đầu tiên.', 'Lá Xanh', 'vi', 5, 1, 2],
  ['Ý tưởng cho giờ sinh hoạt', 'Em muốn thử một hoạt động kể chuyện bằng ba bức ảnh.', 'Học Trò', 'vi', 0, 0, 0]
]
for (const [title, body, pen, lang, paper, approved, col] of samples)
  store.run('INSERT INTO posts (board, title, body, pen, lang, link, paper, col, approved, author, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    board, title, body, pen, lang, '', paper, col, approved, approved ? null : demo.users.hs, now)

store.run('UPDATE posts SET pinned = 1 WHERE board = ? AND title = ?', board, samples[0][0])
store.run('INSERT INTO comments (post, body, pen, created) VALUES (?, ?, ?, ?)', 1, 'Mình sẽ thử ghi lại ý tưởng sau giờ học!', 'Chim Sẻ', now)
store.run('INSERT INTO hearts (post, user) VALUES (?, ?), (?, ?)', 1, demo.users.gv, 1, demo.users.hs)
const awaiting = store.get('SELECT id FROM posts WHERE board = ? AND NOT approved', board)
if (awaiting) notify(store, awaiting.id, 'review', demo.users.hs)

function stop() {
  server.close()
  server.closeAllConnections()
}
server.once('close', () => rmSync(dir, { recursive: true, force: true }))
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
server.on('error', err => {
  console.error(err.code === 'EADDRINUSE' ? 'Cổng đang bận. Thử: PORT=3001 npm run demo' : err.message)
  stop()
  process.exitCode = 1
})
server.listen(+(process.env.PORT ?? 3000), '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}`
  console.log(`Moabom đang chạy tại ${url}. Chọn vai học sinh hoặc giáo viên trên trang đầu.`)
  if (process.platform === 'darwin' && !process.env.NO_OPEN) spawn('open', [url], { stdio: 'ignore' }).on('error', () => {})
})
