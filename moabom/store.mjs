import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { installAccessSchema, recordStudentClearance, restrictionFor } from './access.mjs'

const derive = promisify(scrypt)
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
export const MIN_PASSWORD = 10
export const SESSION_MS = 14 * 24 * 60 * 60 * 1000
export const digest = text => createHash('sha256').update(text).digest('hex')
export const newToken = (bytes = 32) => randomBytes(bytes).toString('base64url')
export const userName = name => name.normalize('NFC').trim().toLowerCase()

export function openStore(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dir, 'bang.sqlite'))
  const version = db.prepare('PRAGMA user_version').get().user_version
  if (version !== 1 && db.prepare('SELECT count(*) AS n FROM sqlite_master').get().n) {
    db.close()
    throw Error(`Dữ liệu trong ${dir} do bản thử cũ tạo ra, bản này không đọc được. Đổi tên thư mục đó rồi chạy lại.`)
  }
  db.exec(`
    PRAGMA user_version = 1;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS users (
      name TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('gv', 'hs')), salt TEXT NOT NULL, hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS teacher_requests (
      user TEXT PRIMARY KEY REFERENCES users(name) ON DELETE CASCADE, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS registration_details (
      user TEXT PRIMARY KEY REFERENCES users(name) ON DELETE CASCADE,
      school_level TEXT CHECK (school_level IN ('primary', 'middle', 'high')),
      scoped INTEGER NOT NULL CHECK (scoped IN (0, 1)));
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS class_lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT, class INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      day INTEGER NOT NULL CHECK (day BETWEEN 0 AND 6), start TEXT NOT NULL, end TEXT NOT NULL CHECK (start < end),
      title TEXT NOT NULL, room TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS class_lessons_weekday ON class_lessons(class, day, start);
    CREATE TABLE IF NOT EXISTS class_news (
      id INTEGER PRIMARY KEY AUTOINCREMENT, class INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      title TEXT NOT NULL, body TEXT NOT NULL, pinned INTEGER NOT NULL CHECK (pinned IN (0, 1)),
      created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS class_news_latest ON class_news(class, pinned, id);
    CREATE TABLE IF NOT EXISTS class_teachers (
      class INTEGER PRIMARY KEY REFERENCES classes(id) ON DELETE CASCADE,
      teacher TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS class_teachers_teacher ON class_teachers(teacher);
    CREATE TABLE IF NOT EXISTS members (
      class INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      user TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE, PRIMARY KEY (class, user));
    CREATE TABLE IF NOT EXISTS class_permissions (
      class INTEGER NOT NULL, user TEXT NOT NULL,
      post INTEGER NOT NULL CHECK (post IN (0, 1)), comment INTEGER NOT NULL CHECK (comment IN (0, 1)),
      react INTEGER NOT NULL CHECK (react IN (0, 1)), PRIMARY KEY (class, user),
      FOREIGN KEY (class, user) REFERENCES members(class, user) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS boards (
      id INTEGER PRIMARY KEY, class INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, about TEXT NOT NULL,
      color TEXT NOT NULL, columns TEXT NOT NULL, review INTEGER NOT NULL, open INTEGER NOT NULL,
      comments INTEGER NOT NULL, public INTEGER NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY, board INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
      title TEXT NOT NULL, body TEXT NOT NULL, pen TEXT NOT NULL, lang TEXT NOT NULL, link TEXT NOT NULL,
      paper INTEGER NOT NULL, col INTEGER NOT NULL, approved INTEGER NOT NULL, pinned INTEGER NOT NULL DEFAULT 0,
      author TEXT REFERENCES users(name) ON DELETE SET NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS posts_board ON posts(board);
    CREATE TABLE IF NOT EXISTS post_feedback (
      post INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE, note TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS images (
      post INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE, key TEXT NOT NULL,
      width INTEGER NOT NULL, height INTEGER NOT NULL, data BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS media (
      post INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE, key TEXT NOT NULL,
      name TEXT NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY, post INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, body TEXT NOT NULL,
      pen TEXT NOT NULL, author TEXT REFERENCES users(name) ON DELETE SET NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS comments_post ON comments(post);
    CREATE TABLE IF NOT EXISTS translations (
      post INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, lang TEXT NOT NULL,
      title TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (post, lang));
    CREATE TABLE IF NOT EXISTS translated (month TEXT PRIMARY KEY, chars INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS hearts (
      post INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE, PRIMARY KEY (post, user));
    CREATE TABLE IF NOT EXISTS saved_posts (
      user TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE,
      post INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, PRIMARY KEY (user, post));
    CREATE INDEX IF NOT EXISTS saved_posts_post ON saved_posts(post);
    CREATE TABLE IF NOT EXISTS profiles (
      user TEXT PRIMARY KEY REFERENCES users(name) ON DELETE CASCADE,
      name TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '',
      avatar TEXT NOT NULL DEFAULT '', notices INTEGER NOT NULL DEFAULT 15);
    CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE,
      post INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, kind TEXT NOT NULL, actor TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS notices_user ON notices(user, id);
    CREATE UNIQUE INDEX IF NOT EXISTS one_reaction_notice ON notices(user, post, actor) WHERE kind = 'reacted';
    CREATE TABLE IF NOT EXISTS board_shelf (
      board INTEGER PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
      creator TEXT REFERENCES users(name) ON DELETE SET NULL, trashed INTEGER,
      archived_drive INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL DEFAULT 0,
      revision INTEGER NOT NULL DEFAULT 0, export_hash TEXT, export_revision INTEGER, archive_consent INTEGER);
    CREATE VIEW IF NOT EXISTS live_boards AS
      SELECT b.* FROM boards b LEFT JOIN board_shelf s ON s.board = b.id WHERE s.trashed IS NULL;
    CREATE TABLE IF NOT EXISTS folders (
      id INTEGER PRIMARY KEY, user TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE,
      name TEXT NOT NULL, UNIQUE(user, name));
    CREATE TABLE IF NOT EXISTS board_visits (
      user TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE,
      board INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
      seen INTEGER NOT NULL DEFAULT 0, favorite INTEGER NOT NULL DEFAULT 0,
      folder INTEGER REFERENCES folders(id) ON DELETE SET NULL, PRIMARY KEY (user, board));
  `)
  installAccessSchema(db)
  const cache = new Map()
  const sql = text => cache.get(text) ?? cache.set(text, db.prepare(text)).get(text)
  return {
    close: () => db.close(),
    get: (text, ...args) => sql(text).get(...args),
    all: (text, ...args) => sql(text).all(...args),
    iterate: (text, ...args) => sql(text).iterate(...args),
    run: (text, ...args) => sql(text).run(...args),
    transaction(work) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = work()
        db.exec('COMMIT')
        return result
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
    }
  }
}

const hash = async (password, salt) => (await derive(password.normalize('NFC'), Buffer.from(salt, 'hex'), 64, COST)).toString('hex')

export const validName = name => /^[\p{L}\p{N}._@#-]{1,40}$/u.test(name)
// Mật khẩu phát cho học sinh: bỏ các ký tự dễ nhìn nhầm như 0/o, 1/l.
export const easyPassword = () => Array.from({ length: 10 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[randomInt(31)]).join('')

// Chuẩn bị mật khẩu ngoài giao dịch SQLite để cấp tài khoản theo danh sách trong một lần lưu.
export async function prepareUserChange(name, role, password, { onlyNew = false, registration } = {}) {
  const key = userName(name)
  if (!validName(key)) throw Error('Tên đăng nhập chỉ gồm chữ, số và các dấu . _ - @ #')
  if (password.length < MIN_PASSWORD) throw Error(`Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự`)
  const salt = randomBytes(16).toString('hex')
  const value = await hash(password, salt)
  return store => {
    const old = store.get('SELECT role FROM users WHERE name = ?', key)
    if (old && (onlyNew || old.role !== role)) return false
    store.run('INSERT INTO users VALUES (?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET salt = excluded.salt, hash = excluded.hash', key, role, salt, value)
    if (registration) saveRegistration(store, key, registration)
    store.run('DELETE FROM sessions WHERE user = ?', key)
    return true
  }
}

// Tạo tài khoản hoặc đặt lại mật khẩu. Đặt lại thì đăng xuất mọi máy.
export async function setUser(store, name, role, password, options) {
  const write = await prepareUserChange(name, role, password, options)
  return store.transaction(() => write(store))
}

function saveRegistration(store, name, registration) {
  store.run(`INSERT INTO registration_details VALUES (?, ?, ?)
    ON CONFLICT(user) DO UPDATE SET school_level = excluded.school_level, scoped = excluded.scoped`,
  name, registration.schoolLevel, Number(registration.role === 'gv'))
  if (registration.role === 'hs') recordStudentClearance(store, name)
}

// Cho phép hoàn tất đăng ký cũ sau khi xác nhận đúng mật khẩu và phân loại tuổi lại.
export async function completeRegistration(store, name, password, registration) {
  const restriction = restrictionFor(store, name)
  const legacyTeacher = restriction === 'e_finishRegistration'
  if (!legacyTeacher && !(restriction === 'e_refreshAge' && registration.role === 'hs')) return false
  const credential = store.get('SELECT salt FROM users WHERE name = ?', name)
  if (!await checkPassword(store, name, password)) return false
  return store.transaction(() => {
    if (restrictionFor(store, name) !== restriction ||
        !store.get('SELECT 1 FROM users WHERE name = ? AND salt = ?', name, credential.salt)) return false
    if (legacyTeacher) {
      store.run('DELETE FROM teacher_requests WHERE user = ?', name)
      store.run('UPDATE users SET role = ? WHERE name = ?', registration.role, name)
    }
    saveRegistration(store, name, registration)
    store.run('DELETE FROM sessions WHERE user = ?', name)
    return true
  })
}

export async function checkPassword(store, name, password) {
  // Tên không có thật vẫn tính băm, để thời gian trả lời không lộ tên có thật.
  const user = store.get('SELECT * FROM users WHERE name = ?', userName(name))
  const { salt, hash: expected } = user ?? { salt: '00'.repeat(16), hash: '00'.repeat(64) }
  const same = timingSafeEqual(Buffer.from(await hash(password, salt)), Buffer.from(expected))
  return same && user ? { name: user.name, role: user.role } : null
}
export function newSession(store, name) {
  const token = newToken()
  store.run('DELETE FROM sessions WHERE expires <= ?', Date.now())
  store.run('INSERT INTO sessions VALUES (?, ?, ?)', digest(token), name, Date.now() + SESSION_MS)
  return token
}
export const sessionOf = (store, token) => token
  ? store.get(`SELECT u.name, u.role, coalesce(d.scoped, 0) AS scoped, d.school_level AS schoolLevel
    FROM sessions s JOIN users u ON u.name = s.user LEFT JOIN registration_details d ON d.user = u.name
    WHERE s.token = ? AND s.expires > ? AND EXISTS (SELECT 1 FROM account_restrictions a WHERE a.name = u.name AND a.error IS NULL)`, digest(token), Date.now()) ?? null
  : null

// Đếm trước khi xử lý, để gửi dồn cùng lúc cũng không vượt được giới hạn.
export class Limiter {
  constructor(max, minutes) { Object.assign(this, { max, windowMs: minutes * 60_000, hits: new Map() }) }
  allow(key) {
    const now = Date.now()
    for (const [k, h] of this.hits) if (h.until <= now) this.hits.delete(k)
    const hit = this.hits.get(key) ?? { count: 0, until: now + this.windowMs }
    if (hit.count >= this.max) return false
    hit.count++
    this.hits.set(key, hit)
    return true
  }
  reset(key) { this.hits.delete(key) }
}
