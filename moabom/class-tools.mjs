export function classPermissions(store, classId, user) {
  const row = store.get('SELECT post, comment, react FROM class_permissions WHERE class = ? AND user = ?', classId, user)
  return { post: row?.post !== 0, comment: row?.comment !== 0, react: row?.react !== 0 }
}

export function classRoster(store, cls) {
  return store.all(`SELECT u.name, (SELECT count(*) FROM posts p JOIN live_boards b ON b.id = p.board
    WHERE p.author = u.name AND b.class = m.class) AS posts,
    coalesce(cp.post, 1) AS canPost, coalesce(cp.comment, 1) AS canComment, coalesce(cp.react, 1) AS canReact
    FROM members m JOIN users u ON u.name = m.user
    LEFT JOIN class_permissions cp ON cp.class = m.class AND cp.user = m.user
    WHERE m.class = ? AND u.role = 'hs' ORDER BY u.name`, cls.id).map(row => ({
    name: row.name, posts: row.posts, classes: [{ id: cls.id, name: cls.name }],
    permissions: { post: !!row.canPost, comment: !!row.canComment, react: !!row.canReact }
  }))
}

export function classActivity(store, classId) {
  return store.get(`SELECT
    (SELECT count(*) FROM members WHERE class = ?) AS students,
    count(CASE WHEN p.approved THEN 1 END) AS approved,
    count(CASE WHEN NOT p.approved AND f.post IS NULL THEN 1 END) AS waiting,
    coalesce(sum((SELECT count(*) FROM comments c WHERE c.post = p.id)), 0) AS comments
    FROM posts p JOIN live_boards b ON b.id = p.board
    LEFT JOIN post_feedback f ON f.post = p.id WHERE b.class = ?`, classId, classId)
}

export function classNews(store, classId) {
  return store.all('SELECT id, title, body, pinned, created FROM class_news WHERE class = ? ORDER BY pinned DESC, id DESC', classId)
}

export function recentClassNews(store, user, schoolAccess) {
  return store.all(`SELECT n.id, n.class AS classId, c.name AS className, n.title, n.created, n.pinned
      FROM class_news n JOIN classes c ON c.id = n.class
      WHERE NOT c.archived AND (? OR EXISTS (SELECT 1 FROM members m WHERE m.class = c.id AND m.user = ?)
        OR (? AND EXISTS (SELECT 1 FROM class_instructors i WHERE i.class = c.id AND i.teacher = ?)))
      ORDER BY n.pinned DESC, n.id DESC LIMIT 4`, Number(schoolAccess), user.name, Number(user.role === 'gv'), user.name)
}

export function rosterCsv(roster) {
  const cell = value => {
    const text = String(value)
    return '"' + (/^[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
  }
  const heading = ['username', 'posts', 'can_post', 'can_comment', 'can_react']
  const rows = roster.map(({ name, posts, permissions }) =>
    [name, posts, Number(permissions.post), Number(permissions.comment), Number(permissions.react)])
  return '\uFEFF' + [heading, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
