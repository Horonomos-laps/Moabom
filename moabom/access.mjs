const INVITE_AGE = 7 * 24 * 60 * 60 * 1000

export function installAccessSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS teacher_approvals (
      user TEXT PRIMARY KEY REFERENCES users(name) ON DELETE CASCADE,
      reviewer TEXT REFERENCES users(name) ON DELETE SET NULL, reviewed INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS student_clearances (
      user TEXT PRIMARY KEY REFERENCES users(name) ON DELETE CASCADE,
      basis TEXT NOT NULL CHECK (basis IN ('age', 'guardian')),
      reviewer TEXT REFERENCES users(name) ON DELETE SET NULL, reviewed INTEGER NOT NULL);
    CREATE VIEW IF NOT EXISTS account_restrictions AS
      SELECT u.name, CASE
        WHEN u.role = 'gv' AND r.user IS NOT NULL THEN 'e_finishRegistration'
        WHEN u.role = 'gv' AND d.scoped AND a.user IS NULL THEN 'e_teacherPending'
        WHEN u.role = 'hs' AND d.school_level IN ('primary', 'middle') AND s.user IS NULL THEN 'e_refreshAge'
      END AS error
      FROM users u LEFT JOIN registration_details d ON d.user = u.name
      LEFT JOIN teacher_requests r ON r.user = u.name LEFT JOIN teacher_approvals a ON a.user = u.name
      LEFT JOIN student_clearances s ON s.user = u.name;
    CREATE TABLE IF NOT EXISTS class_instructors (
      class INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      teacher TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE,
      owner INTEGER NOT NULL CHECK (owner IN (0, 1)), PRIMARY KEY (class, teacher));
    CREATE UNIQUE INDEX IF NOT EXISTS class_instructors_owner ON class_instructors(class) WHERE owner = 1;
    CREATE INDEX IF NOT EXISTS class_instructors_teacher ON class_instructors(teacher);
    INSERT OR IGNORE INTO class_instructors (class, teacher, owner)
      SELECT class, teacher, 1 FROM class_teachers;
    CREATE TABLE IF NOT EXISTS class_invites (
      id INTEGER PRIMARY KEY AUTOINCREMENT, class INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      student TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE,
      inviter TEXT NOT NULL REFERENCES users(name) ON DELETE CASCADE,
      created INTEGER NOT NULL, expires INTEGER NOT NULL, UNIQUE (class, student));
    CREATE INDEX IF NOT EXISTS class_invites_student ON class_invites(student, expires);
  `)
}

export const restrictionFor = (store, name) =>
  store.get('SELECT error FROM account_restrictions WHERE name = ?', name)?.error ?? null

export const pendingTeachers = store => store.all(`
  SELECT name FROM account_restrictions WHERE error = 'e_teacherPending' ORDER BY name`)

export function approveTeacher(store, name, reviewer) {
  return store.transaction(() => {
    const { changes } = store.run(`INSERT INTO teacher_approvals
      SELECT name, ?, ? FROM account_restrictions WHERE name = ? AND error = 'e_teacherPending'`,
    reviewer, Date.now(), name)
    if (changes) store.run('DELETE FROM sessions WHERE user = ?', name)
    return changes === 1
  })
}

export function recordStudentClearance(store, name, reviewer = null) {
  store.run(`INSERT INTO student_clearances VALUES (?, ?, ?, ?)
    ON CONFLICT(user) DO UPDATE SET basis = excluded.basis, reviewer = excluded.reviewer, reviewed = excluded.reviewed`,
  name, reviewer ? 'guardian' : 'age', reviewer, Date.now())
}

export const canManageInstructors = (store, cls, user) => !user.scoped || !!store.get(
  'SELECT 1 FROM class_instructors WHERE class = ? AND teacher = ? AND owner = 1', cls, user.name)

export const instructors = (store, cls) => store.all(`SELECT i.teacher AS name, i.owner,
  a.error IS NULL AS active FROM class_instructors i JOIN account_restrictions a ON a.name = i.teacher
  WHERE i.class = ? ORDER BY i.owner DESC, i.teacher`, cls)

export function addInstructor(store, cls, teacher) {
  const active = store.get(`SELECT 1 FROM users u JOIN account_restrictions a ON a.name = u.name
    WHERE u.name = ? AND u.role = 'gv' AND a.error IS NULL`, teacher)
  if (!active) return false
  store.run('INSERT OR IGNORE INTO class_instructors VALUES (?, ?, 0)', cls, teacher)
  return true
}

export function removeInstructor(store, cls, teacher) {
  return store.transaction(() => {
    const removed = store.run('DELETE FROM class_instructors WHERE class = ? AND teacher = ? AND owner = 0', cls, teacher)
    if (!removed.changes) return false
    const global = store.get('SELECT 1 FROM users u LEFT JOIN registration_details d ON d.user = u.name WHERE u.name = ? AND NOT coalesce(d.scoped, 0)', teacher)
    if (!global) store.run('DELETE FROM class_invites WHERE class = ? AND inviter = ?', cls, teacher)
    return true
  })
}

export function offerClass(store, cls, student, inviter) {
  const now = Date.now()
  return store.run(`INSERT INTO class_invites (class, student, inviter, created, expires)
    SELECT id, ?, ?, ?, ? FROM classes WHERE id = ? AND NOT archived
      AND NOT EXISTS (SELECT 1 FROM members WHERE class = ? AND user = ?)
    ON CONFLICT(class, student) DO UPDATE SET inviter = excluded.inviter, created = excluded.created, expires = excluded.expires
      WHERE class_invites.expires <= excluded.created`, student, inviter, now, now + INVITE_AGE, cls, cls, student).changes > 0
}

export const classInvitesFor = (store, student) => store.all(`SELECT i.id, c.name AS className, i.inviter, i.expires
  FROM class_invites i JOIN classes c ON c.id = i.class JOIN account_restrictions a ON a.name = i.inviter
  WHERE student = ? AND expires > ? AND NOT c.archived AND a.error IS NULL ORDER BY i.created DESC`, student, Date.now())

export const outgoingInvites = (store, cls) => store.all(`SELECT student FROM class_invites
  WHERE class = ? AND expires > ? ORDER BY student`, cls, Date.now())

export function answerClassInvite(store, id, student, accept) {
  return store.transaction(() => {
    const invite = store.get(`SELECT i.class FROM class_invites i JOIN classes c ON c.id = i.class
      JOIN account_restrictions a ON a.name = i.inviter
      WHERE i.id = ? AND i.student = ? AND i.expires > ? AND NOT c.archived AND a.error IS NULL`, id, student, Date.now())
    if (!invite) return false
    if (accept) store.run('INSERT OR IGNORE INTO members VALUES (?, ?)', invite.class, student)
    store.run('DELETE FROM class_invites WHERE id = ? AND student = ?', id, student)
    return true
  })
}
