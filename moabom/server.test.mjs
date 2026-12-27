import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'
import { archiveFolder } from './archive.mjs'
import { cleanJpeg } from './jpeg.mjs'
import { createApp } from './server.mjs'
import { FILE_LIMIT, planBitrate } from './public/compress.js'
import { readZip } from './public/keep.js'
import { snapshot } from './snapshot.mjs'
import { registrationFor } from './registration.mjs'
import { newSession, openStore, setUser, userName } from './store.mjs'
import { WORDS } from './public/words.js'
import { zipChunks } from './zip.mjs'

const dir = mkdtempSync(join(tmpdir(), 'bang-'))
const archiveDir = join(dir, 'archives')
const password = 'mat khau thu 1'
const publicOrigin = 'https://school-test.example'
let app, base
const asked = []
const fakeTranslate = async (texts, from, to) => {
  asked.push([from, to])
  await new Promise(done => setTimeout(done, 20))
  if (texts.includes('hỏng')) throw Error('giả vờ hỏng')
  return texts.map(text => `[${to}] ${text}`)
}
before(async () => {
  app = createApp({ dataDir: dir, postsPer10Min: 100, translate: fakeTranslate, translateMonthly: 200, publicOrigin, archiveDir })
  await setUser(app.store, 'Linh', 'gv', password)
  await setUser(app.store, 'Hoa', 'gv', password)
  for (const name of ['an', 'binh']) await setUser(app.store, name, 'hs', password)
  await new Promise(done => app.server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${app.server.address().port}`
})
after(async () => {
  const closed = new Promise(done => app.server.close(done))
  app.server.closeAllConnections()
  await closed
  rmSync(dir, { recursive: true })
})

// Đọc ZIP không nén qua mục lục ở cuối, đủ để kiểm tra gói tải về.
function unzip(buffer) {
  const files = new Map(), end = buffer.length - 22
  assert.equal(buffer.readUInt32LE(end), 0x06054b50)
  let at = buffer.readUInt32LE(end + 16)
  for (let left = buffer.readUInt16LE(end + 10); left > 0; left--) {
    const size = buffer.readUInt32LE(at + 20), nameSize = buffer.readUInt16LE(at + 28), local = buffer.readUInt32LE(at + 42)
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28)
    files.set(buffer.toString('utf8', at + 46, at + 46 + nameSize), buffer.subarray(start, start + size))
    at += 46 + nameSize + buffer.readUInt16LE(at + 30)
  }
  return files
}

// Mỗi client giữ cookie riêng, như một trình duyệt.
function client() {
  const jar = {}
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method, body: body instanceof FormData ? body : body && JSON.stringify(body),
      headers: { origin: base, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers }
    })
    for (const line of res.headers.getSetCookie()) { const [k, v] = line.split(';')[0].split('='); jar[k] = v }
    const type = res.headers.get('content-type') ?? ''
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) }
  }
  return { call, jar }
}
const signIn = async (name, pass = password) => {
  const c = client()
  assert.equal((await c.call('POST', '/api/login', { name, password: pass })).status, 200)
  return c
}
const teacher = () => signIn('hoa')
const makeClass = async (c, names = ['an', 'binh']) => {
  const { id } = (await c.call('POST', '/api/classes', { name: 'Lớp thử' })).body
  for (const raw of names) {
    const name = userName(raw)
    if (!app.store.get('SELECT 1 FROM users WHERE name = ?', name)) await setUser(app.store, name, 'hs', password)
    app.store.run('INSERT INTO members VALUES (?, ?)', id, name)
  }
  return id
}
const respondToInvite = async (student, inviter, decision = 'accept', offset = 0) => {
  const { invitations } = (await student.call('GET', '/api/home')).body
  const invite = invitations.filter(i => i.inviter === inviter)[offset]
  assert.ok(invite)
  return student.call('POST', '/api/class-invites/' + invite.id + '/' + decision)
}
const makeBoard = async (c, { inClass, ...extra } = {}) =>
  (await c.call('POST', `/api/classes/${inClass ?? await makeClass(c)}/boards`, { public: true,  title: 'Lớp', about: '', color: 'kem', columns: [], review: true, open: true, ...extra })).body.slug
const story = { title: 'Truyện', body: 'Ngày xưa <b>có</b>', pen: 'Mây', lang: 'vi', link: '', paper: 1, col: 0 }
const posts = async (c, slug) => (await c.call('GET', '/api/boards/' + slug)).body.posts

test('tám ngôn ngữ có đủ khóa và chỗ điền số hoặc tên', () => {
  assert.deepEqual(Object.keys(WORDS), ['vi', 'ko', 'en', 'ru', 'mn', 'uz', 'kk', 'km'])
  for (const [locale, words] of Object.entries(WORDS)) {
    assert.deepEqual(Object.keys(words).sort(), Object.keys(WORDS.en).sort(), locale)
    for (const [key, value] of Object.entries(WORDS.en)) {
      assert.ok(words[key]?.trim(), `${locale}: ${key}`)
      assert.equal(words[key].includes('{n}'), value.includes('{n}'), `${locale}: ${key}`)
    }
  }
})

test('trang cài đặt và ảnh bìa được phục vụ, đăng nhập thử chỉ bật ở demo', async () => {
  const guest = client()
  const settings = await guest.call('GET', '/cai-dat')
  assert.equal(settings.status, 200)
  assert.match(settings.body.toString(), /<html lang="ko">/)
  assert.equal((await guest.call('GET', '/welcome.jpg')).status, 200)
  assert.equal((await guest.call('GET', '/today.js')).status, 200)
  for (const path of ['/ke-hoach', '/lich-hoc', '/thoi-khoa-bieu', '/goc-hoc-tap', '/on-tap', '/planner.js', '/study.js', '/schedule.js', '/practice.js'])
    assert.equal((await guest.call('GET', path)).status, 200)
  assert.equal((await guest.call('GET', '/api/home')).status, 401)
  assert.equal((await guest.call('GET', '/api/demo')).status, 404)
  assert.equal((await guest.call('POST', '/api/demo/login', { role: 'gv' })).status, 404)
})

test('Vercel phục vụ các trang và chuyển API, ảnh đến máy chủ đã cấu hình', () => {
  const config = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url)))
  assert.equal(config.outputDirectory, 'public')
  const proxy = config.routes.find(route => route.env)
  assert.deepEqual(proxy.env, ['SD_BACKEND_ORIGIN'])
  const routeMatch = route => new RegExp('^' + route.src + '$')
  assert.equal('/api/home'.replace(routeMatch(proxy), proxy.dest), '${SD_BACKEND_ORIGIN}/api/home')
  assert.equal('/anh/1/demo.jpg'.replace(routeMatch(proxy), proxy.dest), '${SD_BACKEND_ORIGIN}/anh/1/demo.jpg')
  const pages = config.routes.find(route => route.dest === '/index.html')
  for (const path of ['/lop/1', '/b/goc-sang-tao', '/cai-dat', '/thu-vien', '/ke-hoach', '/lich-hoc', '/thoi-khoa-bieu', '/goc-hoc-tap', '/on-tap'])
    assert.match(path, routeMatch(pages))
  assert.doesNotMatch('/app.js', routeMatch(pages))
})

test('máy chủ nhận yêu cầu qua tên miền giao diện được cấu hình', async () => {
  const guest = client()
  assert.equal((await guest.call('POST', '/api/login', { name: 'hoa', password }, { origin: publicOrigin })).status, 200)
  assert.equal((await guest.call('POST', '/api/logout', {}, { origin: 'https://other.example' })).status, 403)
})

test('chỉ tác giả và giáo viên thấy lời nhắn, sửa xong bài quay lại hàng duyệt', async () => {
  const gv = await teacher(), a = await signIn('an'), b = await signIn('binh'), guest = client()
  const id = await makeClass(gv), slug = await makeBoard(gv, { inClass: id })
  const boardPath = '/api/boards/' + slug
  await a.call('POST', boardPath + '/posts', story)
  const [post] = await posts(gv, slug)
  const postPath = '/api/posts/' + post.id
  const note = 'Hãy viết thêm về cách em làm.'
  assert.equal((await a.call('POST', postPath + '/return', { note })).status, 403)
  assert.equal((await gv.call('POST', postPath + '/return', { note: '' })).status, 400)
  assert.equal((await gv.call('POST', postPath + '/return', { note })).status, 200)
  assert.equal((await gv.call('POST', postPath + '/approve', {})).status, 409)
  assert.equal((await posts(a, slug))[0].feedback, note)
  assert.equal((await posts(gv, slug))[0].feedback, note)
  assert.deepEqual(await posts(b, slug), [])
  assert.deepEqual(await posts(guest, slug), [])
  assert.equal((await gv.call('GET', '/api/classes/' + id)).body.boards[0].waiting, 0)
  await gv.call('PUT', boardPath, { title: 'Lớp', color: 'kem', columns: [], review: false, public: true })
  const revised = await a.call('PUT', postPath, { ...story, body: 'Bài đã sửa' })
  assert.equal(revised.body.approved, false)
  assert.equal((await posts(a, slug))[0].feedback, null)
  assert.equal((await gv.call('GET', '/api/classes/' + id)).body.boards[0].waiting, 1)
  assert.equal((await gv.call('POST', postPath + '/approve', {})).status, 200)
  assert.equal((await posts(guest, slug))[0].body, 'Bài đã sửa')
  assert.equal(Object.hasOwn((await posts(guest, slug))[0], 'feedback'), false)
})

const segment = (marker, data) => { const h = Buffer.from([0xff, marker, 0, 0]); h.writeUInt16BE(data.length + 2, 2); return Buffer.concat([h, data]) }
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xe0, Buffer.from('JFIF')), segment(0xe1, Buffer.from('Exif GPS 37.5')), segment(0xfe, Buffer.from('ghi chu')),
  segment(0xc0, Buffer.from([8, 0, 20, 0, 30, 1, 1, 0x11, 0])), segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 3, 0xff, 0xd9]), Buffer.from('duoi la')])

test('làm sạch JPEG: bỏ EXIF, ghi chú và phần đính thêm', () => {
  const clean = cleanJpeg(jpeg)
  assert.deepEqual([clean.width, clean.height], [30, 20])
  assert.ok(clean.data.includes('JFIF'))
  for (const s of ['Exif', 'GPS', 'ghi chu', 'duoi la']) assert.ok(!clean.data.includes(s), s)
  for (const bad of [Buffer.from('<svg>'), jpeg.subarray(0, 30), Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2])]) assert.equal(cleanJpeg(bad), null)
})

test('khách xem được nhưng không đăng, không thả tim', async () => {
  const slug = await makeBoard(await teacher(), { review: false }), guest = client()
  await (await signIn('an')).call('POST', `/api/boards/${slug}/posts`, story)
  const [post] = await posts(guest, slug)
  assert.equal(post.edit, false)
  assert.equal((await guest.call('POST', `/api/boards/${slug}/posts`, story)).status, 401)
  assert.equal((await guest.call('POST', `/api/posts/${post.id}/heart`)).status, 401)
  assert.equal((await guest.call('DELETE', '/api/posts/' + post.id)).status, 401)
})

test('học sinh không có quyền giáo viên', async () => {
  const a = await signIn('an'), slug = await makeBoard(await teacher())
  assert.equal((await a.call('GET', '/api/home')).status, 200)
  for (const [method, path] of [['POST', '/classes'], ['PUT', '/classes/1'], ['DELETE', '/classes/1'], ['POST', '/classes/1/boards'], ['POST', '/classes/1/students'], ['DELETE', '/classes/1/students/binh'], ['POST', `/boards/${slug}/copy`], ['PUT', '/boards/' + slug], ['DELETE', '/boards/' + slug], ['GET', '/students'], ['POST', '/students/binh/password'], ['DELETE', '/students/binh']])
    assert.equal((await a.call(method, '/api' + path, method === 'GET' ? undefined : {})).status, 403, method + path)
})

test('giáo viên tạo, đặt lại và xóa tài khoản học sinh, không đụng được giáo viên', async () => {
  const gv = await teacher(), id = await makeClass(gv, []), slug = await makeBoard(gv, { review: false, inClass: id }), add = `/api/classes/${id}/students`
  const { body: beforeConsent } = await gv.call('POST', add, { names: ['lan'], guardianConsent: false })
  assert.deepEqual(beforeConsent.created, [])
  assert.equal(app.store.get('SELECT name FROM users WHERE name = ?', 'lan'), undefined)
  const provisioning = { guardianConsent: true, schoolLevel: 'primary' }
  const { body } = await gv.call('POST', add, { names: [' Lan ', 'lan', 'an', 'hoa', ''], ...provisioning })
  assert.deepEqual([body.created.map(s => s.name), body.invited, body.unavailable], [['lan'], ['lan', 'an'], ['hoa']])
  assert.equal(app.store.get('SELECT basis, reviewer FROM student_clearances WHERE user = ?', 'lan').reviewer, 'hoa')
  const lan = await signIn('lan', body.created[0].password)
  assert.equal((await lan.call('GET', '/api/classes/' + id)).status, 403)
  assert.equal((await respondToInvite(lan, 'hoa')).status, 200)
  await lan.call('POST', `/api/boards/${slug}/posts`, story)
  assert.equal((await posts(gv, slug))[0].author, 'lan')
  const reset = (await gv.call('POST', '/api/students/lan/password')).body.created[0].password
  assert.equal((await lan.call('GET', '/api/home')).status, 401)
  await signIn('lan', reset)
  assert.equal((await gv.call('POST', '/api/students/hoa/password')).status, 404)
  assert.equal((await gv.call('DELETE', '/api/students/hoa')).status, 404)
  assert.equal((await gv.call('DELETE', '/api/students/lan')).status, 200)
  assert.equal((await client().call('POST', '/api/login', { name: 'lan', password: reset })).status, 401)
  // Tạo lại cùng tên thì không nhận được bài cũ.
  const again = await signIn('lan', (await gv.call('POST', add, { names: ['lan'], ...provisioning })).body.created[0].password)
  assert.deepEqual((await posts(again, slug)).map(p => p.edit), [false])
  assert.equal((await gv.call('POST', add, { names: ['a b'] })).body.error, 'e_names')
})

test('tự đổi mật khẩu', async () => {
  await setUser(app.store, 'cuong', 'hs', password)
  const c = await signIn('cuong'), other = await signIn('cuong')
  assert.equal((await c.call('POST', '/api/password', { password: 'sai', next: 'mat khau moi 2' })).body.error, 'e_old')
  assert.equal((await c.call('POST', '/api/password', { password, next: 'ngan' })).body.error, 'e_short')
  assert.equal((await c.call('POST', '/api/password', { password, next: 'mat khau moi 2' })).status, 200)
  assert.equal((await c.call('GET', '/api/home')).status, 200)
  assert.equal((await other.call('GET', '/api/home')).status, 401)
  await signIn('cuong', 'mat khau moi 2')
})

test('chỉ giáo viên tạo, sửa, xóa và liệt kê bảng', async () => {
  const slug = await makeBoard(await teacher()), guest = client()
  assert.equal((await guest.call('GET', '/api/home')).status, 401)
  assert.equal((await guest.call('POST', '/api/classes', { title: 'x' })).status, 401)
  assert.equal((await guest.call('PUT', '/api/boards/' + slug, {})).status, 401)
  assert.equal((await guest.call('DELETE', '/api/boards/' + slug)).status, 401)
  assert.equal((await guest.call('GET', '/api/boards/khong-co')).status, 404)
})

test('bài chờ duyệt chỉ người viết và giáo viên thấy, kể cả ảnh', async () => {
  const gv = await teacher(), slug = await makeBoard(gv), a = await signIn('an'), b = await signIn('binh')
  const sent = await a.call('POST', `/api/boards/${slug}/posts`, { ...story, image: jpeg.toString('base64') })
  assert.deepEqual([sent.status, sent.body.approved], [201, false])
  const [mine] = await posts(a, slug)
  assert.equal(mine.mine, true)
  assert.deepEqual(await posts(b, slug), [])
  assert.equal((await b.call('GET', mine.image.src)).status, 404)
  assert.equal((await b.call('POST', `/api/posts/${mine.id}/heart`)).status, 404)
  assert.ok(!(await a.call('GET', mine.image.src)).body.includes('Exif'))
  assert.equal((await a.call('POST', `/api/posts/${mine.id}/approve`)).status, 403)
  assert.equal((await gv.call('POST', `/api/posts/${mine.id}/approve`)).status, 200)
  assert.equal((await posts(b, slug)).length, 1)
  assert.equal((await b.call('GET', mine.image.src)).status, 200)
  assert.ok(!JSON.stringify(await posts(b, slug)).includes('author'))
})

test('sửa và xóa: chỉ bài của mình, sửa xong phải duyệt lại', async () => {
  const gv = await teacher(), slug = await makeBoard(gv), a = await signIn('an'), b = await signIn('binh')
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const { id } = (await posts(a, slug))[0]
  await gv.call('POST', `/api/posts/${id}/approve`)
  assert.equal((await b.call('PUT', '/api/posts/' + id, story)).status, 403)
  assert.equal((await b.call('DELETE', '/api/posts/' + id)).status, 403)
  assert.equal((await a.call('PUT', '/api/posts/' + id, { ...story, title: 'Mới' })).status, 200)
  assert.deepEqual(await posts(b, slug), [])
  assert.equal((await client().call('DELETE', '/api/posts/' + id)).status, 404)
  assert.equal((await gv.call('DELETE', '/api/posts/' + id)).status, 200)
})

test('tim: mỗi tài khoản một lần, bấm lại thì bỏ', async () => {
  const gv = await teacher(), slug = await makeBoard(gv, { review: false }), a = await signIn('an')
  assert.equal((await a.call('POST', `/api/boards/${slug}/posts`, story)).body.approved, true)
  const { id } = (await posts(a, slug))[0]
  await a.call('POST', `/api/posts/${id}/heart`)
  await (await signIn('binh')).call('POST', `/api/posts/${id}/heart`)
  assert.equal((await posts(a, slug))[0].hearts, 2)
  await a.call('POST', `/api/posts/${id}/heart`)
  assert.deepEqual([(await posts(a, slug))[0].hearts, (await posts(a, slug))[0].loved], [1, false])
})

test('lớp: người ngoài không xem, không đăng được bảng riêng', async () => {
  const gv = await teacher(), id = await makeClass(gv, ['an']), slug = await makeBoard(gv, { inClass: id, public: false, review: false })
  const an = await signIn('an'), binh = await signIn('binh'), guest = client()
  await an.call('POST', `/api/boards/${slug}/posts`, { ...story, image: jpeg.toString('base64') })
  const [post] = await posts(an, slug)
  assert.equal((await an.call('GET', post.image.src)).status, 200)
  for (const [who, status] of [[guest, 401], [binh, 403]]) {
    assert.equal((await who.call('GET', '/api/boards/' + slug)).status, status)
    assert.equal((await who.call('GET', `/api/boards/${slug}/live`)).status, status)
    assert.equal((await who.call('GET', '/api/classes/' + id)).status, status)
    assert.equal((await who.call('POST', `/api/boards/${slug}/posts`, story)).status, status)
    assert.equal((await who.call('GET', post.image.src)).status, 404)
    assert.equal((await who.call('GET', `/api/posts/${post.id}/comments`)).status, 404)
    assert.equal((await who.call('POST', `/api/posts/${post.id}/heart`)).status, 404)
  }
  assert.ok(!(await binh.call('GET', '/api/home')).body.classes.some(c => c.id === id))
  const mine = (await an.call('GET', '/api/home')).body.classes.find(c => c.id === id)
  assert.deepEqual(mine, { id, name: 'Lớp thử', archived: false, boards: 1 })
  // Bảng mở cho người có link: xem được, vẫn không đăng được.
  const open = await makeBoard(gv, { inClass: id })
  assert.equal((await binh.call('GET', '/api/boards/' + open)).body.class, null)
  assert.equal((await binh.call('POST', `/api/boards/${open}/posts`, story)).body.error, 'e_notMember')
  await gv.call('DELETE', `/api/classes/${id}/students/an`)
  assert.equal((await an.call('GET', '/api/boards/' + slug)).status, 403)
})

test('lưu trữ, chép bảng và xóa lớp', async () => {
  const gv = await teacher(), id = await makeClass(gv), other = await makeClass(gv, []), an = await signIn('an')
  const slug = await makeBoard(gv, { inClass: id, columns: ['A'], review: false })
  await an.call('POST', `/api/boards/${slug}/posts`, story)
  const copy = (await gv.call('POST', `/api/boards/${slug}/copy`, { class: other })).body.slug
  const { board, posts: none, class: cls } = (await gv.call('GET', '/api/boards/' + copy)).body
  assert.deepEqual([board.columns, board.public, none, cls.id], [['A'], false, [], other])
  await gv.call('PUT', '/api/classes/' + id, { name: 'Cũ', archived: true })
  assert.equal((await an.call('GET', '/api/boards/' + slug)).body.board.open, false)
  assert.equal((await an.call('POST', `/api/boards/${slug}/posts`, story)).body.error, 'e_closed')
  await gv.call('DELETE', '/api/classes/' + id)
  assert.equal((await gv.call('GET', '/api/boards/' + slug)).status, 404)
  assert.equal((await gv.call('GET', '/api/boards/' + copy)).status, 200)
  await signIn('an')
})

test('dịch: đúng quyền, dịch một lần, sửa bài thì dịch lại, có trần theo tháng', async () => {
  const gv = await teacher(), slug = await makeBoard(gv, { public: false, review: false }), a = await signIn('an'), b = await signIn('binh')
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const { id } = (await posts(a, slug))[0], url = `/api/posts/${id}/translation/`
  assert.equal((await client().call('POST', url + 'ko')).status, 404)
  assert.equal((await b.call('POST', url + 'vi')).status, 400)
  assert.equal((await b.call('POST', url + 'xx')).status, 400)
  const both = await Promise.all([a.call('POST', url + 'ko'), b.call('POST', url + 'ko')])
  for (const r of both) assert.deepEqual(r.body, { title: '[ko] ' + story.title, body: '[ko] ' + story.body })
  await b.call('POST', url + 'ko')
  assert.equal(asked.length, 1)
  await a.call('PUT', '/api/posts/' + id, { ...story, title: 'Khác' })
  assert.equal((await b.call('POST', url + 'ko')).body.title, '[ko] Khác')
  const used = () => app.store.get('SELECT chars FROM translated').chars, before = used()
  await a.call('PUT', '/api/posts/' + id, { ...story, title: 'hỏng' })
  assert.equal((await b.call('POST', url + 'ko')).body.error, 'e_tr')
  assert.equal(used(), before)
  await a.call('PUT', '/api/posts/' + id, { ...story, body: 'x'.repeat(200) })
  assert.equal((await b.call('POST', url + 'ko')).body.error, 'e_trFull')
})

test('bình luận: quyền xem, viết, xóa và giữ nguyên emoji', async () => {
  const gv = await teacher(), slug = await makeBoard(gv), a = await signIn('an'), b = await signIn('binh'), guest = client()
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const url = `/api/posts/${(await posts(a, slug))[0].id}/comments`, words = { body: 'Hay quá 👩‍🏫❤️', pen: 'Gió' }
  assert.equal((await b.call('GET', url)).status, 404)
  assert.equal((await b.call('POST', url, words)).status, 404)
  await gv.call('POST', url.replace('comments', 'approve'))
  assert.equal((await guest.call('POST', url, words)).status, 401)
  assert.equal((await b.call('POST', url, { ...words, body: ' ' })).body.error, 'e_noText')
  assert.equal((await b.call('POST', url, words)).status, 200)
  const [seen] = (await guest.call('GET', url)).body.comments
  assert.deepEqual(seen, { id: seen.id, ...words, edit: false })
  assert.equal((await gv.call('GET', url)).body.comments[0].author, 'binh')
  assert.equal((await a.call('DELETE', '/api/comments/' + seen.id)).status, 403)
  assert.equal((await posts(guest, slug))[0].comments, 1)
  assert.equal((await b.call('DELETE', '/api/comments/' + seen.id)).status, 200)
  assert.equal((await b.call('POST', url, { ...words, body: '👍' })).status, 200)
  assert.equal((await guest.call('GET', url)).body.comments[0].body, '👍')
  await gv.call('PUT', '/api/boards/' + slug, { title: 'Lớp', color: 'kem', columns: [], comments: false, public: true })
  assert.equal((await b.call('POST', url, words)).body.error, 'e_noComments')
})

test('từ chối dữ liệu xấu', async () => {
  const gv = await teacher(), slug = await makeBoard(gv, { columns: ['A', 'B'] }), c = await signIn('an')
  const cases = { e_pen: { pen: ' ' }, e_lang: { lang: 'xx' }, e_link: { link: 'javascript:alert(1)' }, e_empty: { body: '' }, e_bad: { col: 2 }, e_image: { image: 'AAAA' }, e_long: { title: 'x'.repeat(121) } }
  for (const [code, change] of Object.entries(cases)) {
    const res = await c.call('POST', `/api/boards/${slug}/posts`, { ...story, ...change })
    assert.deepEqual([res.status, res.body.error], [400, code])
  }
  assert.equal((await c.call('POST', `/api/boards/${slug}/posts`, { ...story, body: 'x'.repeat(7e6) }).catch(() => ({ status: 413 }))).status, 413)
  assert.equal((await gv.call('POST', `/api/classes/${await makeClass(gv)}/boards`, { title: 'x', color: 'kem', columns: Array(9).fill('c') })).body.error, 'e_columns')
})

test('bảng đóng thì học sinh không gửi hay sửa được', async () => {
  const gv = await teacher(), slug = await makeBoard(gv), a = await signIn('an')
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const { id } = (await posts(a, slug))[0]
  await gv.call('PUT', '/api/boards/' + slug, { title: 'Lớp', color: 'kem', columns: [], open: false })
  assert.equal((await a.call('POST', `/api/boards/${slug}/posts`, story)).status, 403)
  assert.equal((await a.call('PUT', '/api/posts/' + id, story)).status, 403)
  assert.equal((await a.call('DELETE', '/api/posts/' + id)).status, 200)
})

test('bảng mới mặc định cho bài hiện ngay, sửa xong vẫn hiện', async () => {
  const slug = await makeBoard(await teacher(), { review: undefined }), a = await signIn('an'), b = await signIn('binh')
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const [post] = await posts(b, slug)
  assert.equal(post.approved, true)
  await a.call('PUT', '/api/posts/' + post.id, { ...story, title: 'Mới' })
  assert.equal((await posts(b, slug))[0].title, 'Mới')
})

test('chặn yêu cầu từ trang khác', async () => {
  const gv = await teacher()
  assert.equal((await gv.call('POST', '/api/classes', { name: 'x' }, { origin: 'https://xau.example' })).status, 403)
})

test('báo trực tiếp khi có bài mới', async () => {
  const slug = await makeBoard(await teacher())
  const stop = new AbortController()
  const live = await fetch(`${base}/api/boards/${slug}/live`, { signal: stop.signal })
  const reader = live.body.getReader()
  await reader.read()
  await (await signIn('an')).call('POST', `/api/boards/${slug}/posts`, story)
  assert.match(new TextDecoder().decode((await reader.read()).value), /^data:/)
  stop.abort()
})

function wav(size) {
  const bytes = Buffer.alloc(size)
  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(size - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(8000, 24)
  bytes.writeUInt32LE(8000, 28)
  bytes.writeUInt16LE(1, 32)
  bytes.writeUInt16LE(8, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(size - 44, 40)
  return bytes
}

function upload(bytes, name, fields = {}) {
  const form = new FormData()
  form.append('post', JSON.stringify({ ...story, body: '', ...fields }))
  form.append('media', new Blob([bytes]), name)
  return form
}

test('giáo viên lưu bốn nền riêng, bài viết và cài đặt bảng vẫn giữ nguyên', async () => {
  const c = await teacher(), a = await signIn('an')
  const slug = await makeBoard(c, { color: 'tim', title: 'Góc sáng tạo', columns: ['Ý tưởng'] })
  const path = '/api/boards/' + slug
  assert.equal((await c.call('POST', path + '/posts', story)).status, 201)
  const initial = (await c.call('GET', path)).body
  assert.equal(initial.board.color, 'tim')
  assert.equal((await a.call('PATCH', path, { color: 'spring' })).status, 403)
  assert.equal((await c.call('PATCH', path, { color: 'dem' })).status, 400)
  for (const color of ['notebook', 'spring', 'hills', 'shore']) {
    assert.equal((await c.call('PATCH', path, { color })).status, 200)
    const updated = (await c.call('GET', path)).body
    assert.deepEqual(updated.board, { ...initial.board, color })
    assert.deepEqual(updated.posts, initial.posts)
  }
  assert.equal(WORDS.vi.appName, 'Moabom')
  assert.equal(WORDS.ko.appName, '모아봄')
})

test('ảnh nền mới đọc được và tải tệp ghi âm tới 25 MB với quyền xem và range', async () => {
  const c = await teacher(), a = await signIn('an'), b = await signIn('binh')
  const slug = await makeBoard(c, { color: 'spring', public: false })
  for (const scene of ['spring', 'hills', 'shore']) assert.equal((await c.call('GET', '/' + scene + '.jpg')).status, 200)
  assert.equal((await c.call('GET', '/api/boards/' + slug)).body.board.color, 'spring')
  const target = '/api/boards/' + slug + '/posts'
  assert.equal((await a.call('POST', target, upload(Buffer.alloc(100), 'sai.wav'))).status, 400)
  assert.equal((await a.call('POST', target, upload(wav(25_000_001), 'lon.wav'))).status, 413)
  const bytes = wav(25_000_000)
  assert.equal((await a.call('POST', target, upload(bytes, 'ghi âm.wav'))).status, 201)
  const [entry] = await posts(a, slug)
  assert.equal(entry.media.name, 'ghi âm.wav')
  assert.equal((await b.call('GET', entry.media.src)).status, 404)
  await c.call('POST', '/api/posts/' + entry.id + '/approve', {})
  const segment = await b.call('GET', entry.media.src, undefined, { Range: 'bytes=0-43' })
  assert.equal(segment.status, 206)
  assert.equal(segment.headers.get('content-range'), 'bytes 0-43/25000000')
  assert.deepEqual(segment.body, bytes.subarray(0, 44))
  assert.equal((await client().call('GET', entry.media.src)).status, 404)
  assert.equal((await b.call('GET', entry.media.src, undefined, { Range: 'bytes=25000000-' })).status, 416)
  assert.equal((await a.call('PUT', '/api/posts/' + entry.id, { ...story, body: '' })).status, 200)
  assert.equal((await posts(a, slug))[0].media.name, 'ghi âm.wav')
  const header = Buffer.from([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
  assert.equal((await a.call('PUT', '/api/posts/' + entry.id, upload(header, 'video.mp4'))).status, 200)
  assert.equal((await posts(a, slug))[0].media.type, 'video/mp4')
  assert.equal((await a.call('PUT', '/api/posts/' + entry.id, { ...story, removeMedia: true })).status, 200)
  assert.equal((await posts(a, slug))[0].media, null)
})

test('hồ sơ, thư mục, yêu thích, thùng rác và thông báo thuộc đúng tài khoản', async () => {
  const c = await teacher(), a = await signIn('an'), b = await signIn('binh')
  const slug = await makeBoard(c, { public: false })
  assert.equal((await a.call('PUT', '/api/account/profile', { name: 'Cây xanh', bio: 'Xin chào', avatar: '🌱' })).status, 200)
  assert.equal((await a.call('GET', '/api/account')).body.profile.name, 'Cây xanh')
  assert.notEqual((await b.call('GET', '/api/account')).body.profile.name, 'Cây xanh')
  const folder = (await a.call('POST', '/api/library/folders', { name: 'Bài tập' })).body.id
  const shelf = '/api/library/boards/' + slug
  await posts(a, slug)
  assert.equal((await a.call('PUT', shelf, { favorite: true, folder })).status, 200)
  assert.ok((await b.call('PUT', shelf, { folder })).status >= 400)
  const saved = (await a.call('GET', '/api/library')).body.boards.find(row => row.slug === slug)
  assert.ok(saved.seen && saved.favorite && saved.folder === folder)
  await a.call('POST', '/api/boards/' + slug + '/posts', story)
  const [entry] = await posts(c, slug)
  await c.call('POST', '/api/posts/' + entry.id + '/approve', {})
  await b.call('POST', '/api/posts/' + entry.id + '/comments', { pen: 'Tím', body: 'Xin chào!' })
  assert.ok((await a.call('GET', '/api/account/notices')).body.entries.some(row => row.slug === slug && row.kind === 'commented'))
  assert.ok(!(await b.call('GET', '/api/account/notices')).body.entries.some(row => row.slug === slug))
  await c.call('DELETE', '/api/boards/' + slug)
  assert.equal((await a.call('GET', '/api/boards/' + slug)).status, 404)
  assert.equal((await c.call('POST', shelf + '/restore', {})).status, 200)
  assert.equal((await a.call('GET', '/api/boards/' + slug)).status, 200)
})

test('lưu trữ thử cần đồng ý của người tạo, bản sao đúng và giữ quyền đọc', async () => {
  const c = await teacher(), other = await signIn('linh'), a = await signIn('an')
  const slug = await makeBoard(c, { public: false, review: false })
  const boardPath = '/api/boards/' + slug, archive = boardPath + '/archive'
  await a.call('POST', boardPath + '/posts', upload(wav(84), 'lời kể.wav'))
  const [entry] = await posts(c, slug)
  await a.call('POST', '/api/posts/' + entry.id + '/comments', { body: 'Thử đọc sau khi lưu', pen: 'Mây' })
  const old = Date.now() - 54 * 86_400_000
  app.store.run('UPDATE boards SET created = ? WHERE slug = ?', old, slug)
  app.store.run('UPDATE board_shelf SET updated = ? WHERE board = (SELECT id FROM boards WHERE slug = ?)', old, slug)
  assert.equal((await c.call('GET', '/api/account/notices')).body.reminders.find(row => row.slug === slug).days, 6)
  assert.ok(!(await other.call('GET', '/api/account/notices')).body.reminders.some(row => row.slug === slug))
  assert.equal((await c.call('GET', archive)).status, 403)
  assert.equal((await other.call('POST', archive + '/consent', { approved: true })).status, 403)
  assert.equal((await c.call('POST', archive + '/consent', { approved: true })).status, 200)
  const exported = await c.call('GET', archive)
  assert.equal(exported.status, 200)
  assert.equal((await c.call('POST', archive, { approved: true })).status, 410)
  assert.equal((await posts(c, slug)).length, 1)
  const folder = join(archiveDir, 'gv-hoa')
  mkdirSync(folder, { recursive: true })
  const snapshot = join(folder, slug + '.sqlite')
  writeFileSync(snapshot, exported.body)
  assert.equal((await c.call('POST', archive, { approved: false })).status, 403)
  assert.equal((await c.call('POST', archive, { approved: true })).status, 200)
  assert.equal(app.store.get('SELECT id FROM posts WHERE id = ?', entry.id), undefined)
  const remote = await a.call('GET', boardPath)
  assert.equal(remote.body.archive, true)
  assert.equal(remote.body.posts[0].edit, false)
  assert.equal((await a.call('GET', remote.body.posts[0].media.src)).status, 200)
  assert.equal((await client().call('GET', remote.body.posts[0].media.src)).status, 404)
  const comments = await a.call('GET', '/api/archive/' + slug + '/posts/' + entry.id + '/comments')
  assert.equal(comments.body.comments[0].pen, 'Mây')
  renameSync(snapshot, snapshot + '.offline')
  assert.deepEqual((await a.call('GET', boardPath)).body, { error: 'e_archiveMissing' })
})

test('mức nén vừa 25 MB, không dùng tiếng thấp hơn mức trình duyệt mã hóa được', () => {
  for (const seconds of [30, 60, 300, 600, 1200, 1800]) for (const scale of [1, .75]) {
    const plan = planBitrate(seconds, true, scale)
    assert.ok(plan.audio >= 32_000 && plan.video > 0)
    assert.ok((plan.audio + plan.video) * seconds / 8 < FILE_LIMIT)
  }
  assert.ok(planBitrate(60, true).side > planBitrate(1200, true).side)
  assert.equal(planBitrate(240, false).audio, 128_000)
})

test('trang đọc lại đúng gói ZIP dù dữ liệu đến từng mẩu, báo lỗi khi bị cắt giữa chừng', async () => {
  const files = [['moabom/a.txt', Buffer.from('xin chào')], ['moabom/b/c.bin', Buffer.alloc(5000, 7)], ['moabom/rong.txt', Buffer.alloc(0)]]
  const zip = Buffer.concat([...zipChunks(files)])
  const stream = bytes => new ReadableStream({ start(out) { for (let i = 0; i < bytes.length; i += 7) out.enqueue(new Uint8Array(bytes.subarray(i, i + 7))); out.close() } })
  const got = []
  for await (const [name, data] of readZip(stream(zip))) got.push([name, Buffer.from(data)])
  assert.deepEqual(got, files)
  await assert.rejects(async () => { for await (const file of readZip(stream(zip.subarray(0, 900)))) assert.ok(file) }, /e_folder/)
})

test('chụp dữ liệu để sao lưu: bản sao đọc được khi máy chủ đang chạy, không đè tệp cũ', async () => {
  const target = join(dir, 'sao-luu.sqlite')
  assert.ok(await snapshot(dir, target) > 0)
  assert.equal(statSync(target).mode & 0o777, 0o600)
  const copy = new DatabaseSync(target, { readOnly: true })
  assert.equal(copy.prepare("SELECT role FROM users WHERE name = 'hoa'").get().role, 'gv')
  assert.equal(copy.prepare('PRAGMA user_version').get().user_version, 1)
  copy.close()
  await assert.rejects(snapshot(dir, target))
  await assert.rejects(snapshot(join(dir, 'khong-co'), join(dir, 'khac.sqlite')))
})

test('gói ZIP mở được, đủ tệp, đúng mã kiểm tra và không lộ tên tài khoản', async () => {
  const c = await teacher(), a = await signIn('an'), other = await signIn('linh')
  const slug = await makeBoard(c, { public: false, review: false, title: 'Mùa đông: 1/2 ❄️', columns: ['Ý tưởng'] })
  const path = '/api/boards/' + slug, zip = path + '/archive/zip'
  const form = upload(wav(84), 'Nguyen Van An.wav', { title: '=1+1 <script>' })
  assert.equal((await a.call('POST', path + '/posts', form)).status, 201)
  const [entry] = await posts(c, slug)
  await a.call('POST', '/api/posts/' + entry.id + '/comments', { body: 'Hay <b>quá</b>', pen: 'Mây' })
  assert.equal((await c.call('GET', zip)).status, 403)
  await c.call('POST', path + '/archive/consent', { approved: true })
  assert.equal((await other.call('GET', zip)).status, 403)
  assert.equal((await a.call('GET', zip)).status, 403)
  const got = await c.call('GET', zip + '?lang=vi')
  assert.equal(got.status, 200)
  const files = unzip(got.body), names = [...files.keys()]
  assert.ok(!names.some(name => /[\\:*?"<>|❄\ufe0f]/u.test(name)))
  const find = end => files.get(names.find(name => name.endsWith(end)))
  assert.deepEqual(find('ghi-am-1.wav'), wav(84))
  const page = find('Xem bảng.html').toString()
  assert.ok(page.includes('&#60;script&#62;') && !/<script|<b>/.test(page))
  assert.ok(find('Danh sách bài.csv').toString().includes(`"'=1+1 <script>"`))
  const home = names.find(name => name.endsWith('Xem bảng.html')).slice(0, -'Xem bảng.html'.length)
  const sums = find('kiem-tra.sha256').toString().trim().split('\n').map(line => line.split('  '))
  assert.equal(sums.length, files.size - 2)
  for (const [hash, name] of sums) assert.equal(createHash('sha256').update(files.get(home + name)).digest('hex'), hash)
  const data = JSON.parse(find('bang.json'))
  assert.equal(data.posts[0].comments[0].pen, 'Mây')
  assert.ok(!('author' in data.posts[0]) && !JSON.stringify(data).includes('Nguyen Van An'))
  assert.equal(app.store.get('SELECT export_hash AS h FROM board_shelf WHERE board = (SELECT id FROM boards WHERE slug = ?)', slug).h, null)
})

function bornYearsAgo(years) {
  return (new Date().getUTCFullYear() - years) + '-01-01'
}

test('ngày sinh hợp lệ và các mốc cấp học, đủ 18 tuổi tính theo ngày tại trường', () => {
  const today = new Date('2026-12-25T15:00:00Z')
  assert.equal(registrationFor('hs', '2026-02-31', today), null)
  assert.equal(registrationFor('hs', '2026-12-27', today), null)
  assert.equal(registrationFor('hs', '2015-12-27', today).schoolLevel, 'primary')
  assert.equal(registrationFor('hs', '2015-12-26', today).schoolLevel, 'middle')
  assert.equal(registrationFor('hs', '2011-12-26', today).schoolLevel, 'high')
  assert.equal(registrationFor('hs', '2012-12-27', today).under14, true)
  assert.equal(registrationFor('hs', '2012-12-26', today).under14, false)
  assert.deepEqual(registrationFor('gv', '2008-12-27', today), { role: 'hs', schoolLevel: 'high', under14: false })
  assert.deepEqual(registrationFor('gv', '2008-12-26', today), { role: 'gv', schoolLevel: null, under14: false })
})

test('học sinh từ 14 tuổi tự đăng ký và tự chấp nhận lời mời', async () => {
  const a = client(), c = await teacher()
  const slug = await makeBoard(c, { public: false })
  const boardPath = '/api/boards/' + slug
  const { id } = (await c.call('GET', boardPath)).body.class
  const credentials = { name: 'LopA@Example.com', role: 'hs', password, birthDate: bornYearsAgo(14) }
  assert.equal((await a.call('POST', '/api/register', { ...credentials, role: 'owner' })).status, 400)
  assert.equal((await a.call('POST', '/api/register', { ...credentials, password: 'ngắn' })).status, 400)
  assert.equal((await a.call('POST', '/api/register', { ...credentials, role: 'hs' })).status, 201)
  const { user } = (await a.call('GET', '/api/account')).body
  assert.equal(user.role, 'hs')
  assert.equal(user.name, 'lopa@example.com')
  assert.equal(user.schoolLevel, 'middle')
  assert.equal((await a.call('GET', boardPath)).status, 403)
  assert.equal((await a.call('POST', '/api/classes', { name: 'Lớp riêng' })).status, 403)
  assert.equal((await client().call('POST', '/api/register', { ...credentials, role: 'gv' })).status, 409)
  const invitation = await c.call('POST', '/api/classes/' + id + '/students', { names: [credentials.name] })
  assert.deepEqual(invitation.body.invited, [user.name])
  const { invitations } = (await a.call('GET', '/api/home')).body
  assert.equal(invitations.length, 1)
  const path = '/api/class-invites/' + invitations[0].id + '/accept'
  assert.equal((await a.call('GET', boardPath)).status, 403)
  assert.equal((await c.call('GET', '/api/classes/' + id)).body.activity.students, 2)
  const unrelated = await signIn('binh')
  assert.equal((await unrelated.call('POST', path)).status, 404)
  assert.equal((await respondToInvite(a, 'hoa', 'decline')).status, 200)
  assert.equal((await a.call('POST', path)).status, 404)
  assert.equal((await a.call('GET', boardPath)).status, 403)
  await c.call('POST', '/api/classes/' + id + '/students', { names: [credentials.name] })
  assert.equal((await respondToInvite(a, 'hoa')).status, 200)
  assert.equal((await a.call('GET', boardPath)).status, 200)
  await signIn('LOPA@Example.com')
})

test('giáo viên cần nhà trường xác minh và có thể đồng giảng đúng lớp', async () => {
  const adult = client(), c = await teacher()
  const credentials = { name: 'CoGiao#Demo', password, role: 'gv', birthDate: bornYearsAgo(25) }
  assert.equal((await adult.call('POST', '/api/register', { ...credentials, birthDate: '' })).body.error, 'e_birthDate')
  assert.equal((await adult.call('POST', '/api/register', credentials, { origin: 'https://another.example' })).status, 403)
  const result = await adult.call('POST', '/api/register', credentials)
  assert.equal(result.status, 201)
  assert.deepEqual(result.body, { role: 'gv', schoolLevel: null, pending: true })
  assert.equal(adult.jar.sid, undefined)
  assert.equal((await adult.call('POST', '/api/login', credentials)).body.error, 'e_teacherPending')
  adult.jar.sid = newSession(app.store, 'cogiao#demo')
  assert.equal((await adult.call('GET', '/api/home')).status, 401)
  const pending = await c.call('GET', '/api/teacher-approvals')
  assert.ok(pending.body.teachers.some(t => t.name === 'cogiao#demo'))
  const approval = '/api/teacher-approvals/cogiao%23demo'
  const pupil = await signIn('an')
  assert.equal((await pupil.call('POST', approval, { verified: true })).status, 403)
  assert.equal((await c.call('POST', approval, { verified: false })).body.error, 'e_teacherVerification')
  assert.equal((await c.call('POST', approval, { verified: true })).status, 200)
  assert.equal((await adult.call('GET', '/api/home')).status, 401)
  assert.equal((await adult.call('POST', '/api/login', credentials)).status, 200)
  assert.equal((await adult.call('GET', '/api/teacher-approvals')).status, 403)
  const user = (await adult.call('GET', '/api/account')).body.user
  assert.equal(user.role, 'gv')
  assert.ok(user.scoped)
  const other = await makeClass(c, ['binh'])
  const privateBoard = await makeBoard(c, { inClass: other, public: false })
  const publicBoard = await makeBoard(c, { inClass: other, public: true })
  assert.equal((await adult.call('GET', '/api/boards/' + privateBoard)).status, 403)
  assert.equal((await adult.call('GET', '/api/boards/' + publicBoard)).body.teacher, false)
  assert.equal((await adult.call('PATCH', '/api/boards/' + publicBoard, { color: 'hills' })).status, 403)
  assert.equal((await adult.call('GET', '/api/students')).status, 403)
  assert.equal((await adult.call('GET', '/api/classes/' + other + '/roster.csv')).status, 403)
  assert.equal((await adult.call('POST', '/api/students/binh/password', {})).status, 403)
  const own = await makeClass(adult, ['an'])
  const ownBoard = await makeBoard(adult, { inClass: own, public: false })
  assert.equal((await adult.call('GET', '/api/boards/' + ownBoard)).body.teacher, true)
  assert.deepEqual((await adult.call('GET', '/api/home')).body.classes.map(cls => cls.id), [own])
  assert.ok(!(await adult.call('GET', '/api/library')).body.boards.some(board => board.slug === privateBoard))
  assert.equal((await adult.call('GET', '/api/classes/' + own + '/roster.csv')).status, 200)
  assert.equal(archiveFolder('cogiao#demo'), 'gv-cogiao#demo')
  const instructors = '/api/classes/' + other + '/instructors'
  assert.equal((await c.call('POST', instructors, { name: 'an' })).status, 404)
  assert.equal((await c.call('POST', instructors, { name: 'CoGiao#Demo' })).status, 200)
  assert.equal((await c.call('POST', instructors, { name: 'linh' })).status, 200)
  assert.deepEqual((await adult.call('GET', instructors)).body.instructors.map(i => i.name), ['hoa', 'cogiao#demo', 'linh'])
  assert.equal((await adult.call('GET', '/api/boards/' + privateBoard)).body.teacher, true)
  assert.ok((await adult.call('GET', '/api/library')).body.boards.some(board => board.slug === privateBoard))
  assert.equal((await adult.call('POST', instructors, { name: 'linh' })).status, 403)
  assert.equal((await adult.call('PUT', '/api/classes/' + other, { name: 'New' })).status, 403)
  assert.equal((await c.call('DELETE', instructors + '/hoa')).status, 404)
  const to = '/api/classes/' + other + '/students'
  const created = await adult.call('POST', to, { names: ['new-pupil', 'an'], guardianConsent: true, schoolLevel: 'primary' })
  assert.deepEqual([created.body.created, created.body.invited, created.body.unavailable], [[], ['an'], ['new-pupil']])
  const invite = (await pupil.call('GET', '/api/home')).body.invitations.find(i => i.inviter === 'cogiao#demo')
  assert.ok(invite)
  assert.equal((await c.call('DELETE', instructors + '/cogiao%23demo')).status, 200)
  assert.equal((await pupil.call('POST', '/api/class-invites/' + invite.id + '/accept')).status, 404)
  assert.equal((await adult.call('GET', '/api/boards/' + privateBoard)).status, 403)
})

test('người dưới 18 tuổi đăng ký hoặc hoàn tất tài khoản cũ sẽ dùng quyền học sinh', async () => {
  const a = client(), guest = client()
  const child = { name: 'hoc-sinh-moi', role: 'gv', birthDate: bornYearsAgo(13), password }
  assert.equal((await a.call('POST', '/api/register', child)).body.error, 'e_under14')
  assert.equal((await a.call('POST', '/api/register', { ...child, role: 'hs' })).status, 403)
  assert.equal(app.store.get('SELECT 1 FROM users WHERE name = ?', child.name), undefined)
  child.birthDate = bornYearsAgo(16)
  const signup = await a.call('POST', '/api/register', child)
  assert.equal(signup.status, 201)
  assert.deepEqual(signup.body, { role: 'hs', schoolLevel: 'high' })
  assert.equal((await a.call('POST', '/api/classes', { name: 'Không được cấp' })).status, 403)
  await setUser(app.store, 'gv-cho-cu', 'gv', password)
  app.store.run('INSERT INTO teacher_requests VALUES (?, ?)', 'gv-cho-cu', Date.now())
  const old = { ...child, name: 'gv-cho-cu' }
  assert.equal((await guest.call('POST', '/api/login', old)).body.error, 'e_finishRegistration')
  assert.equal((await guest.call('POST', '/api/register', { ...old, password: 'mat khau sai' })).status, 409)
  assert.equal((await guest.call('POST', '/api/register', old)).status, 200)
  assert.equal((await guest.call('GET', '/api/account')).body.user.role, 'hs')
})

test('tài khoản học sinh cũ cần xác nhận lại, lưu riêng quyết định của trường', async () => {
  const old = 'hoc-sinh-thcs-cu', staff = await teacher(), student = client()
  await setUser(app.store, old, 'hs', password)
  app.store.run('INSERT INTO registration_details VALUES (?, ?, 0)', old, 'middle')
  student.jar.sid = newSession(app.store, old)
  assert.equal((await student.call('GET', '/api/home')).status, 401)
  assert.equal((await student.call('POST', '/api/login', { name: old, password })).body.error, 'e_refreshAge')
  const details = { name: old, password, role: 'hs', birthDate: bornYearsAgo(13) }
  assert.equal((await student.call('POST', '/api/register', details)).body.error, 'e_under14')
  const cls = await makeClass(staff, []), path = '/api/classes/' + cls + '/students'
  assert.deepEqual((await staff.call('POST', path, { names: [old] })).body.guardianRequired, [old])
  const clearance = await staff.call('POST', path, { names: [old], guardianConsent: true, schoolLevel: 'middle' })
  assert.deepEqual(clearance.body.created, [])
  assert.deepEqual(clearance.body.invited, [old])
  assert.equal((await student.call('GET', '/api/home')).status, 401)
  assert.equal((await signIn(old)).jar.sid.length > 0, true)
  const second = 'hoc-sinh-du-14-cu'
  await setUser(app.store, second, 'hs', password)
  app.store.run('INSERT INTO registration_details VALUES (?, ?, 0)', second, 'middle')
  assert.equal((await student.call('POST', '/api/register', { ...details, name: second, birthDate: bornYearsAgo(14) })).status, 200)
  assert.equal(app.store.get('SELECT basis FROM student_clearances WHERE user = ?', second).basis, 'age')
})

test('lời mời chỉ còn hiệu lực khi lớp đang mở, chưa hết hạn và chưa bị thu hồi', async () => {
  const staff = await teacher(), student = await signIn('an')
  const cls = await makeClass(staff, []), path = '/api/classes/' + cls
  await staff.call('POST', path + '/students', { names: ['an'] })
  const inviteId = () => app.store.get('SELECT id FROM class_invites WHERE class = ? AND student = ?', cls, 'an').id
  const accept = id => student.call('POST', '/api/class-invites/' + id + '/accept')
  const expired = inviteId()
  app.store.run('UPDATE class_invites SET expires = ? WHERE id = ?', Date.now() - 1, expired)
  assert.equal((await accept(expired)).status, 404)
  await staff.call('POST', path + '/students', { names: ['an'] })
  const cancelled = inviteId()
  assert.equal((await staff.call('DELETE', path + '/invites/an')).status, 200)
  assert.equal((await accept(cancelled)).status, 404)
  await staff.call('POST', path + '/students', { names: ['an'] })
  const archived = inviteId()
  await staff.call('PUT', path, { name: 'Lớp lưu trữ', archived: true })
  assert.equal((await accept(archived)).status, 404)
  assert.equal((await staff.call('POST', path + '/students', { names: ['an'] })).body.error, 'e_classArchived')
  await staff.call('PUT', path, { name: 'Mở lại lớp', archived: false })
  assert.equal((await accept(archived)).status, 404)
  assert.equal((await student.call('GET', path)).status, 403)
})

test('cấp tài khoản theo danh sách kiểm tra lại trạng thái lớp trước khi lưu', async () => {
  const staff = await teacher()
  const cls = await makeClass(staff, []), path = '/api/classes/' + cls
  const names = Array.from({ length: 12 }, (_, index) => 'cap-khi-luu-tru-' + index)
  const pending = staff.call('POST', path + '/students', { names, guardianConsent: true, schoolLevel: 'primary' })
  await new Promise(done => setTimeout(done, 20))
  const archived = await staff.call('PUT', path, { name: 'Đã lưu trữ', archived: true })
  assert.equal(archived.status, 200)
  assert.equal((await pending).body.error, 'e_classArchived')
  for (const name of names) assert.equal(app.store.get('SELECT 1 FROM users WHERE name = ?', name), undefined)
})

test('mở bản sao cũ giữ chủ lớp và khôi phục được nhiều giáo viên trong SQLite', async () => {
  const legacyDir = join(dir, 'legacy-class'), restoredDir = join(dir, 'restore-check')
  const legacy = openStore(legacyDir)
  await setUser(legacy, 'truong', 'gv', password)
  await setUser(legacy, 'dong-giang', 'gv', password)
  legacy.run('INSERT INTO classes (id, name, created) VALUES (1, ?, ?)', 'Lớp kiểm thử', Date.now())
  legacy.run('INSERT INTO class_teachers VALUES (1, ?)', 'truong')
  legacy.close()
  const migrated = openStore(legacyDir)
  assert.equal(migrated.get('SELECT owner FROM class_instructors WHERE teacher = ?', 'truong').owner, 1)
  migrated.run('INSERT INTO class_instructors VALUES (1, ?, 0)', 'dong-giang')
  mkdirSync(restoredDir)
  await snapshot(legacyDir, join(restoredDir, 'bang.sqlite'))
  migrated.close()
  const restored = openStore(restoredDir)
  try {
    const teachers = restored.all('SELECT teacher, owner FROM class_instructors ORDER BY owner DESC')
    assert.deepEqual(teachers.map(i => [i.teacher, i.owner]), [['truong', 1], ['dong-giang', 0]])
    assert.deepEqual(restored.all('PRAGMA foreign_key_check'), [])
  } finally { restored.close() }
})

test('giáo viên đổi quyền từng học sinh, xem hoạt động và xuất danh sách đúng lớp', async () => {
  const c = await teacher(), a = await signIn('an'), b = await signIn('binh')
  const id = await makeClass(c, ['an', 'binh', '@CSV-mau'])
  const slug = await makeBoard(c, { inClass: id, review: false, public: false })
  const path = '/api/boards/' + slug
  await c.call('POST', path + '/posts', story)
  const [entry] = await posts(c, slug)
  const rights = '/api/classes/' + id + '/students/an/permissions'
  const off = { post: false, comment: false, react: false }
  assert.equal((await a.call('PUT', rights, off)).status, 403)
  assert.equal((await c.call('PUT', rights, off)).status, 200)
  assert.deepEqual((await a.call('GET', path)).body.permissions, off)
  assert.equal((await a.call('POST', path + '/posts', story)).body.error, 'e_featureRestricted')
  assert.equal((await a.call('POST', '/api/posts/' + entry.id + '/comments', { pen: 'Mây', body: 'Bình luận' })).body.error, 'e_featureRestricted')
  assert.equal((await a.call('POST', '/api/posts/' + entry.id + '/heart', {})).body.error, 'e_featureRestricted')
  assert.equal((await b.call('POST', path + '/posts', story)).status, 201)
  const activity = (await c.call('GET', '/api/classes/' + id)).body.activity
  assert.equal(activity.approved, 2)
  assert.equal(activity.students, 3)
  const roster = await c.call('GET', '/api/classes/' + id + '/roster.csv')
  assert.equal(roster.status, 200)
  assert.match(roster.body.toString(), /"an","0","0","0","0"/)
  assert.ok(roster.body.toString().includes("'@csv-mau"))
  assert.equal((await a.call('GET', '/api/classes/' + id + '/roster.csv')).status, 403)
  assert.equal((await c.call('PUT', rights, { ...off, post: true })).status, 200)
  assert.equal((await a.call('POST', path + '/posts', story)).status, 201)
})

test('lưu bài theo tài khoản, chỉ lưu được bài đã duyệt mà người dùng xem được', async () => {
  const c = await teacher(), a = await signIn('an'), b = await signIn('binh')
  const cls = await makeClass(c, ['an', 'binh'])
  const slug = await makeBoard(c, { inClass: cls, public: false })
  const path = '/api/boards/' + slug + '/posts'
  assert.equal((await a.call('POST', path, story)).status, 201)
  const [post] = await posts(a, slug)
  const bookmark = '/api/posts/' + post.id + '/saved'
  assert.equal((await a.call('PUT', bookmark, { saved: true })).status, 404)
  await c.call('POST', '/api/posts/' + post.id + '/approve', {})
  assert.equal((await client().call('PUT', bookmark, { saved: true })).status, 401)
  assert.equal((await a.call('PUT', bookmark, { saved: true })).status, 200)
  assert.equal((await a.call('PUT', bookmark, { saved: true })).status, 200)
  assert.equal((await posts(a, slug))[0].saved, true)
  assert.equal((await posts(b, slug))[0].saved, false)
  await c.call('DELETE', '/api/classes/' + cls + '/students/an')
  assert.equal((await a.call('PUT', bookmark, { saved: false })).status, 404)
  await c.call('POST', '/api/classes/' + cls + '/students', { names: ['an'] })
  assert.equal((await respondToInvite(a, 'hoa')).status, 200)
  assert.equal((await a.call('PUT', bookmark, { saved: false })).status, 200)
  assert.equal((await posts(a, slug))[0].saved, false)
})

test('đăng xuất, đổi mật khẩu và khóa khi sai nhiều lần', async () => {
  const gv = await teacher(), old = { ...gv.jar }
  await gv.call('POST', '/api/logout')
  Object.assign(gv.jar, old)
  assert.equal((await gv.call('GET', '/api/home')).status, 401)
  const other = await teacher()
  await setUser(app.store, 'hoa', 'gv', password)
  assert.equal((await other.call('GET', '/api/home')).status, 401)
  const codes = (await Promise.all(Array.from({ length: 10 }, () => client().call('POST', '/api/login', { name: 'hoa', password: 'sai' })))).map(r => r.status)
  assert.equal(codes.filter(c => c === 401).length, 8)
  assert.equal((await client().call('POST', '/api/login', { name: 'hoa', password })).status, 429)
})

test('giáo viên quản lý lịch theo lớp, học sinh chỉ thấy lịch lớp mình và giờ không được chồng nhau', async () => {
  const gv = await signIn('linh'), member = await signIn('an'), outside = await signIn('binh')
  const cls = await makeClass(gv, ['an']), other = await makeClass(gv, ['binh'])
  const path = '/api/classes/' + cls + '/lessons'
  const lesson = { day: 0, start: '09:00', end: '09:40', title: 'Toán', room: '201' }
  assert.equal((await member.call('POST', path, lesson)).status, 403)
  assert.equal((await gv.call('POST', path, { ...lesson, end: '08:30' })).body.error, 'e_lessonInput')
  const created = await gv.call('POST', path, lesson)
  assert.equal(created.status, 201)
  const id = created.body.id
  assert.equal((await gv.call('POST', path, { ...lesson, start: '09:10' })).body.error, 'e_lessonOverlap')
  assert.equal((await gv.call('POST', path, { ...lesson, start: '09:40', end: '10:00' })).status, 201)
  assert.equal((await gv.call('PUT', '/api/classes/' + other + '/lessons/' + id, lesson)).status, 404)
  assert.equal((await gv.call('PUT', path + '/' + id, { ...lesson, title: 'Hình học' })).status, 200)
  assert.equal((await member.call('GET', '/api/home')).body.lessons.find(l => l.id === id).title, 'Hình học')
  assert.ok(!(await outside.call('GET', '/api/home')).body.lessons.some(l => l.id === id))
  assert.equal((await member.call('DELETE', path + '/' + id)).status, 403)
  assert.equal((await gv.call('DELETE', path + '/' + id)).status, 200)
  assert.equal((await gv.call('PUT', '/api/classes/' + cls, { name: 'Lớp thử', archived: true })).status, 200)
  assert.ok(!(await member.call('GET', '/api/home')).body.lessons.some(l => l.classId === cls))
  assert.equal((await gv.call('POST', path, lesson)).body.error, 'e_classArchived')
})

test('thông báo lớp chỉ đọc trong lớp và chỉ giáo viên phụ trách được đăng, ghim hoặc xóa', async () => {
  const gv = await signIn('linh'), member = await signIn('an'), outside = await signIn('binh')
  const cls = await makeClass(gv, ['an'])
  const path = '/api/classes/' + cls
  const post = { title: 'Mang sách', body: 'Mang một cuốn sách yêu thích.', pinned: false }
  assert.equal((await member.call('POST', path + '/news', post)).status, 403)
  const first = await gv.call('POST', path + '/news', post)
  assert.equal(first.status, 201)
  assert.equal((await gv.call('POST', path + '/news', { ...post, title: 'Nhắc lịch' })).status, 201)
  assert.equal((await gv.call('PUT', path + '/news/' + first.body.id, { ...post, pinned: true })).status, 200)
  const classroom = await member.call('GET', path)
  assert.equal(classroom.body.news[0].id, first.body.id)
  assert.equal(classroom.body.news[0].pinned, 1)
  assert.equal((await outside.call('GET', path)).status, 403)
  assert.ok(!(await outside.call('GET', '/api/home')).body.news.some(news => news.classId === cls))
  const headlines = (await member.call('GET', '/api/home')).body.news
  assert.ok(headlines.some(news => news.id === first.body.id && !Object.hasOwn(news, 'body')))
  assert.equal((await member.call('DELETE', path + '/news/' + first.body.id)).status, 403)
  assert.equal((await gv.call('DELETE', path + '/news/' + first.body.id)).status, 200)
  assert.ok(!(await member.call('GET', path)).body.news.some(news => news.id === first.body.id))
})
