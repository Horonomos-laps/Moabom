import qrcode from './qrcode.js'
import { FILE_LIMIT, prepareMedia } from './compress.js'
import { canPickFolder, pickFolder, saveFolder } from './keep.js'
import { LANG_NAMES, WORDS } from './words.js'
import { activityToday, dashboardData, resumeToday, reviewToday, todayHeader, todayMetrics } from './today.js'
import { openPlansFor, planToday, plannerStore, plannerView } from './planner.js'
import { localizeDemo } from './demo-locale.js'
import { nextLessonToday, scheduleView } from './schedule.js'
import { studyView } from './study.js'
import { practiceView } from './practice.js'
import { classNewsPanel, newsOnToday } from './news.js'

const BOARD_THEMES = ['notebook', 'spring', 'hills', 'shore']
const LEGACY_THEMES = { hong: 'spring', la: 'hills', suong: 'shore', dem: 'hills' }
const themeFor = color => BOARD_THEMES.includes(color) ? color : LEGACY_THEMES[color] ?? 'notebook'
const app = document.getElementById('app')
const classId = /^\/lop\/(\d+)$/.exec(location.pathname)?.[1]
const slug = /^\/b\/([\w-]+)$/.exec(location.pathname)?.[1]
const onSettingsPage = location.pathname === '/cai-dat'
const onLibraryPage = location.pathname === '/thu-vien'
const onPlannerPage = location.pathname === '/ke-hoach'
const onCalendarPage = location.pathname === '/lich-hoc'
const onSchedulePage = location.pathname === '/thoi-khoa-bieu'
const onStudyPage = location.pathname === '/goc-hoc-tap'
const onPracticePage = location.pathname === '/on-tap'
const demoPage = document.documentElement.hasAttribute('data-demo')
// Bộ nhớ trình duyệt có thể bị chặn. Khi đó chỉ không nhớ lựa chọn.
const store = {
  get(key) { try { return localStorage.getItem(key) } catch { return null } },
  set(key, value) { try { localStorage.setItem(key, value) } catch {} }
}
const savedUi = store.get('ui')
let ui = Object.hasOwn(WORDS, savedUi) ? savedUi : document.documentElement.lang
const t = (key, n) => (WORDS[ui][key] ?? key).replace('{n}', n)

// Mọi chữ của học sinh đi qua textContent, không bao giờ thành HTML.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false || value === null) continue
    if (key in node && key !== 'list') node[key] = value
    else node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false))
  return node
}
function icon(d) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  path.setAttribute('d', d)
  svg.append(path)
  return svg
}
const HEART = 'M12 20.5S3.5 15.5 3.5 9.3A4.6 4.6 0 0 1 12 6.9a4.6 4.6 0 0 1 8.5 2.4C20.5 15.5 12 20.5 12 20.5z'
const BOOKMARK = 'M6 4h12v16l-6-4-6 4z'
const LINK = 'M10 13l4-4m-6 6-1 1a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m2 1 1-1a3 3 0 0 1 4 4l-4 4a3 3 0 0 1-4 0'
const DOTS = 'M5 12h.01M12 12h.01M19 12h.01'
const GLOBE = 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM3 12h18M12 3c3 2.6 4 5.7 4 9s-1 6.4-4 9c-3-2.6-4-5.7-4-9s1-6.4 4-9z'
const BOOK = 'M12 6v15M3 5c3.5-1.2 6.5-.8 9 1 2.5-1.8 5.5-2.2 9-1v14c-3.5-1.2-6.5-.8-9 1-2.5-1.8-5.5-2.2-9-1z'
const GRID = 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
const PEOPLE = 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM22 21v-2a4 4 0 0 0-3-4M16 3a4 4 0 0 1 0 8'
const ARROW = 'M5 12h14m-6-6 6 6-6 6'
const SUN = 'M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z'
const CHEVRON_LEFT = 'm15 6-6 6 6 6'
const CHEVRON_RIGHT = 'm9 6 6 6-6 6'
const CALENDAR = 'M4 6h16v15H4zM8 3v6m8-6v6M4 11h16'
const LIST = 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01'
const CHECK = 'm5 12 5 5L20 7'
const PLUS = 'M12 5v14M5 12h14'
const SEARCH = 'M16 16l5 5m-3-10a7 7 0 1 1-14 0 7 7 0 0 1 14 0z'
const LOCK = 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4'
const EYE = 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'
const EYE_OFF = 'M3 3l18 18M10.6 6.1A12 12 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3 3.4M6.2 6.2A18 18 0 0 0 2 12s3.5 6 10 6a11 11 0 0 0 5.1-1.2'
const CHAT = 'M4 4h16v13H9l-5 4z'
const SMILE = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 14c1.9 2.7 6.1 2.7 8 0M9 9h.01m6 0h.01'
const SETTINGS = 'M4 7h16M4 17h16M8 4v6m8 4v6'
const BELL = 'M18 9a6 6 0 0 0-12 0c0 6-2 7-2 7v2h16v-2s-2-1-2-7m-8 12h4'
const FOLDER = 'M3 5h7l2 2h9v12H3z'
const action = (label, work, kind = '', glyph) => el('button', {
  type: 'button', className: `btn ${kind}`, onclick: work
}, glyph && icon(glyph), label)
const lockedAction = (label, kind = '', message = 'e_featureRestricted') => el('button', {
  type: 'button', className: ('btn ' + kind + ' locked-action').trim(), title: t(message),
  onclick: () => toast(t(message))
}, icon(LOCK), label)
const roleAction = (allowed, label, work, kind = '', glyph) =>
  allowed ? action(label, work, kind, glyph) : lockedAction(label, kind === 'main' ? '' : kind)

// Nút bấm mở danh sách chọn. id giúp danh sách vẫn mở khi bảng tự vẽ lại.
function menu(id, label, button, items, current, choose) {
  const box = el('details', { className: 'menu', id }, el('summary', { 'aria-label': label, title: label }, button),
    el('div', {}, items.map(([value, text]) => el('button', {
      type: 'button', 'aria-pressed': String(value === current), onclick: () => { box.open = false; choose(value) }
    }, text))))
  // Đẩy danh sách vào trong màn hình khi nút nằm sát mép.
  box.ontoggle = () => {
    const list = box.lastChild
    list.style.translate = ''
    const { left, right } = list.getBoundingClientRect()
    if (box.open) list.style.translate = `${left < 8 ? 8 - left : Math.min(0, innerWidth - 8 - right)}px`
  }
  return box
}
addEventListener('click', e => { for (const box of document.querySelectorAll('.menu[open]')) if (!box.contains(e.target)) box.open = false })
addEventListener('keydown', e => {
  const box = document.querySelector('.menu[open]')
  if (e.key === 'Escape' && box) { box.open = false; box.firstChild.focus() }
})
let toastTimer
function toast(text) {
  const box = document.getElementById('toast')
  // Khi có hộp thoại đang mở, phần ngoài hộp thoại bị che.
  ;(document.querySelector('dialog[open]') ?? document.body).append(box)
  const manual = store.get('manualToast') === 'on'
  box.replaceChildren(text, ...!manual ? [] : [el('button', {
    type: 'button', className: 'toast-close', 'aria-label': t('close'), onclick: () => box.classList.remove('on')
  }, '×')])
  box.classList.add('on')
  clearTimeout(toastTimer)
  if (!manual) toastTimer = setTimeout(() => box.classList.remove('on'), 5000)
}
async function call(method, path, body) {
  let res
  try {
    res = await fetch('/api' + path, { method, headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
      body: body instanceof FormData ? body : body && JSON.stringify(body) })
  } catch { throw Error('e_net') }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(Error(data.error ?? 'e_server'), { status: res.status })
  return demoPage && method === 'GET' ? localizeDemo(data, ui) : data
}
const attempt = work => async (...args) => { try { await work(...args) } catch (err) { toast(t(err.message)) } }

function openDialog(className, ...children) {
  const dialog = el('dialog', { className }, el('div', { className: 'box' }, children))
  dialog.onclose = () => { document.body.append(document.getElementById('toast')); dialog.remove() }
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}
function ask(question, label, work) {
  const dialog = openDialog('edit', el('h2', {}, question), el('div', { className: 'row' },
    el('button', { className: 'btn main', onclick: attempt(async () => { await work(); dialog.close() }) }, label),
    el('button', { className: 'btn', onclick: () => dialog.close() }, t('cancel'))))
}
// Biểu mẫu trong hộp thoại: khóa nút khi đang gửi, giữ nguyên chữ đã gõ khi có lỗi.
function openForm(title, fields, submitLabel, submit, extra) {
  const error = el('p', { className: 'error', hidden: true, role: 'alert' })
  const button = el('button', { className: 'btn main' }, submitLabel)
  const form = el('form', { className: 'box', noValidate: true }, el('h2', {}, title), fields, error,
    el('div', { className: 'row' }, button, el('button', { type: 'button', className: 'btn', onclick: () => dialog.close() }, t('cancel')), extra?.(() => dialog)))
  const dialog = el('dialog', { className: 'edit', 'aria-label': title }, form)
  let dirty = false
  form.oninput = () => { dirty = true }
  // Bấm Esc khi đã viết dở thì hỏi bằng cách yêu cầu bấm Hủy, để không mất bài.
  dialog.oncancel = e => { if (dirty) e.preventDefault() }
  dialog.onclose = () => { document.body.append(document.getElementById('toast')); dialog.remove() }
  form.onsubmit = async e => {
    e.preventDefault()
    button.disabled = true
    button.textContent = t('sending')
    try {
      await submit(new FormData(form))
      dialog.close()
    } catch (err) {
      error.textContent = t(err.message)
      error.hidden = false
      error.scrollIntoView({ block: 'nearest' })
    }
    button.disabled = false
    button.textContent = submitLabel
  }
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}
const field = (label, input, help) => el('label', {}, label, input, help && el('small', {}, help))
const swatches = (legend, name, items, chosen) => el('fieldset', {}, el('legend', {}, legend),
  el('div', { className: 'swatches' }, items.map(([value, className, label], i) =>
    el('span', { className: 'swatch ' + className }, el('input', { type: 'radio', name, value, defaultChecked: value === chosen, 'aria-label': label ?? `${legend} ${i + 1}`, title: label })))))
const check = (name, label, checked, help) => el('label', { className: 'check' }, el('input', { type: 'checkbox', name, defaultChecked: checked }), label, help && el('small', {}, help))
let font = store.get('font') === 'tay' ? 'tay' : 'thuong'
document.documentElement.dataset.font = font
for (const key of ['contrast', 'motion']) document.documentElement.dataset[key] = store.get(key) === 'on' ? 'on' : 'system'
function chooseLanguage(code, again) {
  ui = code
  store.set('ui', code)
  if (demoPage && slug && state) state = localizeDemo(state, code)
  again()
}

function chooseFont(key, again) {
  font = key
  store.set('font', key)
  document.documentElement.dataset.font = key
  again()
}

// Hai lựa chọn của riêng từng người: ngôn ngữ giao diện và kiểu chữ.
const languagePicker = again => el('div', { className: 'row' },
  menu('ngon-ngu', LANG_NAMES[ui], icon(GLOBE), Object.keys(WORDS).map(code => [code, LANG_NAMES[code]]), ui,
    code => chooseLanguage(code, again)),
  menu('kieu-chu', t('font'), 'Aa', [['tay', t('fontHand')], ['thuong', t('fontPlain')]], font,
    key => chooseFont(key, again)))

function themeField(color, preview) {
  const chosen = themeFor(color)
  return el('fieldset', { className: 'board-theme-field' }, el('legend', {}, t('boardBackground')),
    el('div', { className: 'board-theme-options' }, BOARD_THEMES.map(theme => el('label', {
      className: 'board-theme-option ' + theme
    }, el('input', {
      name: 'color', value: theme, type: 'radio', defaultChecked: theme === chosen,
      onchange: preview ? () => preview(theme) : undefined
    }), el('span', { className: 'board-theme-thumb', 'aria-hidden': 'true' }), el('span', {}, t('bg_' + theme))))))
}

function boardForm(board, done, inClass, preset = {}) {
  const b = board ?? { title: '', about: '', color: 'notebook', columns: t('defaultColumns').split('\n'), review: true, open: true, comments: true, public: false, ...preset }
  const columns = el('textarea', { className: 'field', name: 'columns', value: b.columns.join('\n') })
  const columnField = field(t('columns'), columns, t('columnsHelp'))
  columnField.hidden = !b.columns.length
  const layouts = el('fieldset', {}, el('legend', {}, t('layout')), el('div', { className: 'layout-options' },
    [false, true].map(grouped => el('label', { className: 'layout-option' },
      el('input', { type: 'radio', name: 'layout', value: grouped ? 'columns' : 'grid', defaultChecked: grouped === !!b.columns.length,
        onchange: () => { columnField.hidden = !grouped; if (grouped && !columns.value.trim()) columns.value = t('defaultColumns') } }),
      el('strong', {}, t(grouped ? 'groups' : 'grid')), el('small', {}, t(grouped ? 'groupsDescription' : 'gridDescription'))))))
  openForm(board ? t('settings') : t('newBoard'), [
    field(t('boardTitle'), el('input', { className: 'field', name: 'title', maxLength: 100, value: b.title })),
    field(t('about'), el('textarea', { className: 'field', name: 'about', maxLength: 400, value: b.about })),
    layouts, columnField,
    themeField(b.color),
    check('review', t('review'), b.review, t('reviewHelp')),
    check('public', t('public'), b.public, t('publicHelp')),
    check('comments', t('comments'), b.comments, t('commentsHelp')),
    board && check('open', t('open'), b.open)
  ], board ? t('save') : t('create'), async data => {
    const value = {
      title: data.get('title'), about: data.get('about'), color: data.get('color'), columns: data.get('layout') === 'columns' ? data.get('columns').split('\n') : [],
      review: data.has('review'), comments: data.has('comments'), public: data.has('public'), open: !board || data.has('open')
    }
    done(await call(board ? 'PUT' : 'POST', board ? '/boards/' + board.slug : `/classes/${inClass}/boards`, value))
  }, board && (dialog => el('button', {
    type: 'button', className: 'btn bad',
    onclick: () => ask(t('trashAsk'), t('trashBoard'), async () => { await call('DELETE', '/boards/' + board.slug); dialog().close(); location.href = '/thu-vien#trash' })
  }, t('trashBoard'))))
}

const input = props => el('input', { className: 'field', required: true, ...props })
let passwordFieldCount = 0

function passwordField(label, name, { newPassword = false, help } = {}) {
  const id = 'password-' + ++passwordFieldCount
  const box = input({
    id, name, type: 'password', autocomplete: newPassword ? 'new-password' : 'current-password', maxLength: 500,
    'aria-describedby': help ? id + '-help' : undefined
  })
  const toggle = el('button', {
    type: 'button', className: 'password-toggle', 'aria-controls': id,
    'aria-label': t('showPassword'), title: t('showPassword'),
    onclick: () => {
      const show = box.type === 'password'
      box.type = show ? 'text' : 'password'
      const text = t(show ? 'hidePassword' : 'showPassword')
      toggle.setAttribute('aria-label', text)
      toggle.title = text
      toggle.replaceChildren(icon(show ? EYE_OFF : EYE))
    }
  }, icon(EYE))
  return el('div', { className: 'password-field' },
    el('label', { htmlFor: id }, label),
    el('div', { className: 'password-input' }, box, toggle),
    help && el('small', { id: id + '-help' }, help))
}

const loginFields = () => [
  field(t('name'), input({ name: 'name', autocomplete: 'username', autocapitalize: 'none', maxLength: 40 })),
  passwordField(t('password'), 'password')
]
const logIn = form => call('POST', '/login', { name: form.get('name'), password: form.get('password') })
const passwordFields = () => [
  passwordField(t('oldPassword'), 'password'),
  passwordField(t('newPassword'), 'next', { newPassword: true, help: t('newPasswordHelp') })
]

function registerForm(again, showPending) {
  const help = el('p', { className: 'registration-help' }, t('registerStudentHelp'))
  const roles = selectField('role', [['hs', t('roleStudent')], ['gv', t('roleTeacher')]], 'hs', {
    onchange: e => { help.textContent = t(e.target.value === 'gv' ? 'registerTeacherHelp' : 'registerStudentHelp') }
  })
  openForm(t('register'), [
    field(t('accountType'), roles), help,
    field(t('birthDate'), input({ name: 'birthDate', type: 'date', autocomplete: 'bday' }), t('birthDateHelp')),
    field(t('name'), input({ name: 'name', autocomplete: 'username', autocapitalize: 'none', spellcheck: false, maxLength: 40 }), t('e_names')),
    passwordField(t('newPassword'), 'password', { newPassword: true, help: t('newPasswordHelp') }),
    passwordField(t('confirmPassword'), 'confirm', { newPassword: true })
  ], t('register'), async data => {
    const password = data.get('password')
    if (password !== data.get('confirm')) throw Error('e_passwordMismatch')
    const role = data.get('role')
    const result = await call('POST', '/register', { role, name: data.get('name'), password, birthDate: data.get('birthDate') })
    if (result.pending) { showPending(); return }
    await again()
    if (role === 'gv' && result.role === 'hs') setTimeout(() => toast(t('registeredAsStudent')))
  })
}

/* Tài khoản học sinh, chỉ giáo viên mở được */
function handout({ created, ...results }) {
  const list = created.map(s => `${s.name}\t${s.password}`).join('\n')
  const area = el('textarea', { className: 'field tall', readOnly: true, value: list, 'aria-label': t('handout') })
  const dialog = openDialog('edit', el('h2', {}, t(created.length ? 'handout' : 'inviteStudents')),
    Object.entries(results).filter(([, names]) => names.length).map(([key, names]) => el('p', {}, t('invite_' + key, names.join(', ')))),
    created.length > 0 && [el('p', {}, t('handoutHelp')), area], el('div', { className: 'row' },
      created.length > 0 && el('button', { className: 'btn main', onclick: async () => { try { await navigator.clipboard.writeText(list); toast(t('copiedList')) } catch { area.select() } } }, t('copyList')),
      el('button', { className: 'btn', onclick: () => dialog.close() }, t('close'))))
  // Mật khẩu chỉ hiện một lần, nên Esc không đóng hộp thoại này.
  if (created.length) dialog.oncancel = e => e.preventDefault()
}
// Có lớp thì quản lý học sinh của lớp đó, không có thì xem mọi tài khoản.
const students = (cls, scoped) => attempt(async () => {
  const list = el('ul', { className: 'people' }), pending = el('section', { hidden: true })
  const editPermissions = s => openForm(t('studentPermissions'), ['post', 'comment', 'react'].map((key, index) =>
    check(key, t(['write', 'comment', 'love'][index]), s.permissions[key])), t('save'), async form => {
      await call('PUT', `/classes/${cls.id}/students/${encodeURIComponent(s.name)}/permissions`,
        Object.fromEntries(['post', 'comment', 'react'].map(key => [key, form.has(key)])))
      await load()
    })
  async function load() {
    const { students: all, invitations = [] } = await call('GET', '/students' + (cls ? '?class=' + cls.id : ''))
    const shown = cls ? all.filter(s => s.classes.some(c => c.id === cls.id)) : all
    pending.hidden = !invitations.length
    if (cls) pending.replaceChildren(el('h3', {}, t('pendingInvitations')), el('ul', { className: 'people' },
      invitations.map(({ student }) => el('li', {}, student, action(t('cancelInvite'), attempt(async () => {
        await call('DELETE', `/classes/${cls.id}/invites/${encodeURIComponent(student)}`)
        await load()
      }))))))
    list.replaceChildren(...shown.length ? shown.map(s => el('li', {}, el('span', {}, el('b', {}, s.name), ' · ', t('count', s.posts), !cls && ' · ' + (s.classes.map(c => c.name).join(', ') || t('noClassYet'))), el('div', { className: 'do' },
      s.permissions && action(t('studentPermissions'), () => editPermissions(s)),
      !scoped && el('button', { onclick: () => ask(t('resetAsk', s.name), t('reset'), async () => handout(await call('POST', `/students/${encodeURIComponent(s.name)}/password`))) }, t('reset')),
      cls ? el('button', { onclick: () => ask(t('outClassAsk', s.name), t('outClass'), async () => { await call('DELETE', `/classes/${cls.id}/students/${encodeURIComponent(s.name)}`); await load() }) }, t('outClass'))
        : el('button', { onclick: () => ask(t('removeStudentAsk', s.name), t('removeStudent'), async () => { await call('DELETE', '/students/' + encodeURIComponent(s.name)); await load() }) }, t('removeStudent')))))
      : [el('li', {}, t('noStudents'))])
  }
  await load()
  const dialog = openDialog('edit', el('h2', {}, cls ? `${t('students')} · ${cls.name}` : t('allStudents')), el('div', { className: 'row' },
    cls && !cls.archived && action(t('inviteStudents'), () => inviteForm(cls, load, false), 'main'),
    cls && !cls.archived && !scoped && action(t('provisionStudents'), () => inviteForm(cls, load, true)),
    cls && el('a', { className: 'btn', href: `/api/classes/${cls.id}/roster.csv` }, t('downloadRoster')),
    el('button', { className: 'btn', onclick: () => dialog.close() }, t('close'))), list, pending)
})

function inviteForm(cls, load, provision) {
  const label = t(provision ? 'provisionStudents' : 'inviteStudents')
  openForm(label, [
    field(t('name'), el('textarea', { className: 'field tall', name: 'names', required: true, autocapitalize: 'none', spellcheck: false }), t('addHelp')),
    provision && field(t('schoolLevel'), selectField('schoolLevel', ['primary', 'middle', 'high'].map(level => [level, t('schoolLevel_' + level)]), 'primary')),
    provision && check('guardianConsent', t('guardianConsent'), false)
  ], label, async form => {
    if (provision && !form.has('guardianConsent')) throw Error('e_guardianConsent')
    const result = await call('POST', `/classes/${cls.id}/students`, {
      names: form.get('names').split('\n'), guardianConsent: form.has('guardianConsent'), schoolLevel: form.get('schoolLevel')
    })
    await load()
    handout(result)
  })
}

const approveTeachers = attempt(async () => {
  const list = el('ul', { className: 'people' })
  async function load() {
    const { teachers } = await call('GET', '/teacher-approvals')
    list.replaceChildren(...teachers.length ? teachers.map(({ name }) => el('li', {}, name,
      action(t('approveTeacher'), () => openForm(t('approveTeacher'), [
        el('p', {}, name), check('verified', t('verifyTeacher'), false)
      ], t('approveTeacher'), async form => {
        if (!form.has('verified')) throw Error('e_teacherVerification')
        await call('POST', '/teacher-approvals/' + encodeURIComponent(name), { verified: true })
        await load()
      })))) : [el('li', {}, t('noTeacherRequests'))])
  }
  await load()
  const dialog = openDialog('edit', el('h2', {}, t('teacherApprovals')), list,
    action(t('close'), () => dialog.close()))
})

const classInstructors = cls => attempt(async () => {
  const path = '/classes/' + cls.id + '/instructors', list = el('ul', { className: 'people' })
  async function load() {
    const { instructors, manage } = await call('GET', path)
    list.replaceChildren(...instructors.map(({ name, owner, active }) => el('li', {},
      el('span', {}, name, owner && ' · ' + t('classOwner'), !active && ' · ' + t('teacherPendingShort')),
      manage && !owner && action(t('removeInstructor'), () => ask(t('removeInstructorAsk', name), t('removeInstructor'), async () => {
        await call('DELETE', path + '/' + encodeURIComponent(name))
        await load()
      })))))
    return manage
  }
  const manage = await load()
  const dialog = openDialog('edit', el('h2', {}, t('instructors')), list, el('div', { className: 'row' },
    manage && action(t('addInstructor'), () => openForm(t('addInstructor'), [
      field(t('name'), input({ name: 'name', maxLength: 40, autocapitalize: 'none', spellcheck: false }))
    ], t('addInstructor'), async form => {
      await call('POST', path, { name: form.get('name') })
      await load()
    }), 'main'),
    action(t('close'), () => dialog.close())))
})

function classInvitationList(invitations) {
  if (!invitations?.length) return null
  return el('section', { className: 'class-activity class-invitations', id: 'loi-moi' }, el('h2', {}, t('classInvitations')),
    el('ul', { className: 'people' }, invitations.map(({ id, className, inviter }) => {
      const respond = decision => attempt(async () => {
        await call('POST', '/class-invites/' + id + '/' + decision)
        await home()
      })
      return el('li', {}, el('span', {}, el('b', {}, className), ' · ', t('invitedBy', inviter)),
        el('div', { className: 'row' }, action(t('acceptInvite'), respond('accept'), 'main'),
          action(t('declineInvite'), respond('decline'))))
    })))
}

function classForm(cls, done) {
  openForm(t(cls ? 'editClass' : 'newClass'), [
    field(t('className'), el('input', { className: 'field', name: 'name', maxLength: 80, value: cls?.name ?? '' })),
    cls && check('archived', t('archive'), cls.archived, t('archiveHelp'))
  ], t(cls ? 'save' : 'newClass'), async form =>
    done(await call(cls ? 'PUT' : 'POST', '/classes' + (cls ? '/' + cls.id : ''), { name: form.get('name'), archived: form.has('archived') })),
  cls && (() => el('button', {
    type: 'button', className: 'btn bad',
    onclick: () => ask(t('removeClassAsk'), t('removeClass'), async () => { await call('DELETE', '/classes/' + cls.id); location.href = '/' })
  }, t('removeClass'))))
}

/* Đăng nhập, trang chủ, trang lớp */
function loginPage(again) {
  document.documentElement.lang = ui
  document.title = t('appName')
  const error = el('p', { className: 'error', hidden: true, role: 'alert' })
  const pending = el('p', { className: 'note', hidden: true, role: 'status' })
  const examples = el('div', { className: 'demo-links', hidden: true })
  call('GET', '/demo').then(({ board }) => {
    if (!examples.isConnected) return
    const tryRole = role => attempt(async () => { await call('POST', '/demo/login', { role }); again() })
    examples.replaceChildren(el('strong', {}, t('tryDemo')),
      el('div', { className: 'row' }, action(t('demoStudent'), tryRole('hs')), action(t('demoTeacher'), tryRole('gv'))),
      el('a', { href: '/b/' + board }, t('demoBoard')))
    examples.hidden = false
  }).catch(err => { if (err.status !== 404 && examples.isConnected) toast(t(err.message)) })
  app.replaceChildren(siteBar(null, () => loginPage(again)), el('main', { className: 'home login-page' },
    el('div', { className: 'login-art' }, el('p', {}, t('heroTitle'))), el('div', { className: 'login-content' }, el('form', {
    className: 'enter',
    onsubmit: async e => {
      e.preventDefault()
      try {
        await logIn(new FormData(e.target))
        again()
      } catch (err) { error.textContent = t(err.message); error.hidden = false }
    }
  }, el('h1', {}, t('login')), el('p', {}, t('loginSchool')), error, loginFields(), el('button', { className: 'btn main' }, t('go')),
    action(t('register'), () => registerForm(again, () => {
      error.hidden = true
      pending.textContent = t('e_teacherPending')
      pending.hidden = false
    })), pending,
    el('p', {}, t('student'))), examples)))
}
// Lỗi khi mở trang: chưa đăng nhập thì mời đăng nhập, còn lại thì báo và cho đường về.
function failed(err, again) {
  document.documentElement.lang = ui
  if (err.status === 401) return loginPage(again)
  app.replaceChildren(siteBar(null, again), el('main', { className: 'home error-page' }, el('p', { className: 'note' }, t(err.message)), el('a', { className: 'btn', href: '/' }, t('home'))))
}
const signOut = attempt(async () => { await call('POST', '/logout'); location.href = '/' })
const waitingTag = n => n > 0 && el('span', { className: 'tag' }, t('waiting', n))

function siteBar(user, again) {
  const profile = user && menu('tai-khoan', t('account', user.name),
    el('span', { className: 'account-badge', title: user.displayName || user.name }, user.avatar || [...(user.displayName || user.name)][0]?.toUpperCase()),
    [['settings', t('settings')], ['logout', t('logout')]], null,
    key => { if (key === 'settings') location.href = '/cai-dat'; else signOut() })
  return el('header', { className: 'sitebar' },
    el('a', { className: 'brand', href: '/' }, el('img', { className: 'brand-mark', src: '/icon.svg', alt: '', width: 37, height: 37 }), t('appName')),
    el('div', { className: 'row' }, user && el('a', {
      className: 'btn bell-link', href: '/cai-dat#notices', 'aria-label': t('notifications'), title: t('notifications')
    }, icon(BELL)), languagePicker(again), profile))
}

function workspace(user, activeClass, again, heading, ...content) {
  const teacher = user.role === 'gv'
  const navigation = el('div', { className: 'sidebar-group' },
    el('a', { href: '/', className: 'nav-link', 'aria-current': location.pathname === '/' ? 'page' : undefined }, icon(SUN), t('today')),
    el('a', { href: '/#danh-sach', className: 'nav-link' }, icon(GRID), t('todayClasses')),
    el('a', { href: '/ke-hoach', className: 'nav-link', 'aria-current': onPlannerPage ? 'page' : undefined }, icon(LIST), t('planTasks')),
    el('a', { href: '/lich-hoc', className: 'nav-link', 'aria-current': onCalendarPage ? 'page' : onSchedulePage ? 'location' : undefined }, icon(CALENDAR), t('planCalendar')),
    el('a', { href: '/goc-hoc-tap', className: 'nav-link', 'aria-current': onStudyPage ? 'page' : onPracticePage ? 'location' : undefined }, icon(BOOK), t('studyTools')),
    el('a', { href: '/thu-vien', className: 'nav-link', 'aria-current': onLibraryPage ? 'page' : undefined }, icon(FOLDER), t('library')),
    activeClass && el('a', { href: '/lop/' + activeClass.id, className: 'nav-link', 'aria-current': 'page' }, icon(BOOK), activeClass.name))
  const sidebar = el('nav', { className: 'sidebar', 'aria-label': t('classroom') },
    el('p', { className: 'school-label' }, t('school')), navigation,
    el('div', { className: 'sidebar-group sidebar-secondary' },
      roleAction(teacher && (activeClass ? activeClass.manage : !user.scoped),
        t(activeClass ? 'students' : 'allStudents'), students(activeClass, user.scoped), 'nav-link', PEOPLE),
      teacher && !user.scoped && action(t('teacherApprovals'), approveTeachers, 'nav-link', PEOPLE),
      el('a', { href: '/cai-dat', className: 'nav-link', 'aria-current': onSettingsPage ? 'page' : undefined }, icon(SETTINGS), t('settings'))),
    el('p', { className: 'sidebar-account' }, t('account', user.displayName || user.name)))
  const skip = el('a', { className: 'skip-link', href: '#noi-dung', onclick: event => {
    event.preventDefault()
    document.getElementById('noi-dung').focus()
  } }, t('skipToContent'))
  app.replaceChildren(skip,
    siteBar(user, again), el('div', { className: 'workspace', 'data-school-level': user.schoolLevel }, sidebar,
      el('main', { className: 'home', id: 'noi-dung', tabIndex: -1 }, heading, content)))
}

function tile({ href, title, meta, badge, color, glyph, controls }) {
  return el('li', { 'data-name': title }, el(href ? 'a' : 'div', { href, className: href ? '' : 'tile-static' },
    el('span', { className: 'tile-cover ' + color }, el('span', { className: 'tile-icon' }, icon(glyph))),
    el('span', { className: 'tile-info' }, el('strong', {}, title), el('small', {}, meta), badge, href && icon(ARROW))), controls)
}

function tileList(title, items, searchLabel, emptyMessage, actionButton) {
  const list = el('ul', { className: 'boards' }, items)
  const noMatches = el('p', { className: 'note', hidden: true }, t('noMatches'))
  const search = el('label', { className: 'list-search' }, icon(SEARCH),
    el('input', { className: 'field', type: 'search', 'aria-label': searchLabel, placeholder: searchLabel, oninput: e => {
      const query = plain(e.target.value).trim()
      for (const item of list.children) item.hidden = !plain(item.dataset.name).includes(query)
      noMatches.hidden = [...list.children].some(item => !item.hidden)
    } }))
  return el('section', { className: 'tile-list', id: 'danh-sach' },
    el('div', { className: 'section-bar' }, el('h2', {}, title), el('div', { className: 'row' }, items.length > 0 && search, actionButton)),
    items.length ? [list, noMatches] : el('p', { className: 'note empty' }, emptyMessage))
}

async function home() {
  let data
  try { data = await call('GET', '/home') } catch (err) { return failed(err, home) }
  const [library, notices] = await Promise.allSettled([call('GET', '/library'), call('GET', '/account/notices')])
  const dashboard = dashboardData({ classes: data.classes, boards: library.value?.boards ?? [], entries: notices.value?.entries ?? [] })
  const context = { el, icon, t, ui, themeFor, glyphs: {
    arrow: ARROW, board: BOOK, calendar: CALENDAR, review: GRID, notice: BELL, left: CHEVRON_LEFT, right: CHEVRON_RIGHT
  } }
  document.documentElement.lang = ui
  document.title = t('today') + ' · ' + t('appName')
  const teacher = data.user.role === 'gv'
  const cards = data.classes.map((c, i) => tile({
    href: '/lop/' + c.id, title: c.name, glyph: PEOPLE, color: c.archived ? 'old' : BOARD_THEMES[i % BOARD_THEMES.length],
    meta: [t('boardCount', c.boards), teacher && t('studentCount', c.students)].filter(Boolean).join(' · '),
    badge: c.archived ? el('span', { className: 'tag' }, t('archived')) : waitingTag(c.waiting)
  }))
  const classCount = data.classes.filter(cls => !cls.archived).length
  const waiting = dashboard.waiting.reduce((sum, cls) => sum + cls.waiting, 0)
  const openTasks = openPlansFor(data.user.name)
  const metrics = [{ href: '#danh-sach', label: t('todayClasses'), count: classCount, glyph: GRID, tone: 'plum' }]
  if (openTasks) metrics.push({ href: '/ke-hoach', label: t('planTasks'), count: openTasks.length, glyph: LIST, tone: 'mint' })
  if (teacher) metrics.push({ href: waiting ? '#can-duyet' : '#danh-sach', label: t('todayReview'), count: waiting, glyph: CHECK, tone: 'amber' })
  else if (data.invitations?.length) metrics.push({ href: '#loi-moi', label: t('classInvitations'), count: data.invitations.length, glyph: PEOPLE, tone: 'amber' })
  else if (notices.status === 'fulfilled') metrics.push({ href: '/cai-dat#notices', label: t('notifications'),
    count: dashboard.entries.filter(entry => !entry.read).length, glyph: BELL, tone: 'blue' })
  const heading = todayHeader(context)
  const spotlight = el('div', { className: 'today-spotlight' }, nextLessonToday(context, data.lessons ?? []), todayMetrics(context, metrics))
  const feed = el('div', { className: 'today-grid' },
    el('div', { className: 'today-stack' }, reviewToday(context, dashboard.waiting),
      planToday(context, openTasks),
      resumeToday(context, { boards: dashboard.recent, failed: library.status === 'rejected', retry: home })),
    el('div', { className: 'today-stack' }, newsOnToday(context, data.news ?? []),
      activityToday(context, { entries: dashboard.entries, activeDates: dashboard.activeDates, failed: notices.status === 'rejected', retry: home })))
  workspace(data.user, null, home, heading, classInvitationList(data.invitations), spotlight, feed,
    tileList(t('todayClasses'), cards, t('searchClasses'), t(teacher ? 'noClasses' : 'noClasses2'),
      roleAction(teacher, t('newClass'), () => classForm(null, c => { location.href = '/lop/' + c.id }), 'main', PLUS)))
  if (location.hash === '#danh-sach') document.getElementById('danh-sach')?.scrollIntoView()
}

async function learningPage() {
  let data
  try { data = await call('GET', '/home') } catch (err) { return failed(err, learningPage) }
  const key = onPracticePage ? 'practiceTitle' : onStudyPage ? 'studyTools' : onSchedulePage ? 'studySchedule' : onCalendarPage ? 'planCalendar' : 'planTasks'
  const title = t(key)
  document.documentElement.lang = ui
  document.title = title + ' · ' + t('appName')
  const heading = el('header', { className: 'plan-heading' }, el('h1', {}, title),
    el('p', {}, t(onPracticePage ? 'practiceLocal' : onStudyPage ? 'studyLocal' : onSchedulePage ? 'studyWeekly' : 'planLocal')),
    onCalendarPage && el('a', { className: 'today-panel-link', href: '/thoi-khoa-bieu' }, t('studySchedule')),
    onStudyPage && el('a', { className: 'btn main', href: '/on-tap' }, t('practiceTitle'), icon(ARROW)))
  const context = { el, t, ui, icon, action, ask, call, form: openForm, field, selectField,
    report: error => toast(t(error.message)), glyphs: { plus: PLUS, check: CHECK, left: CHEVRON_LEFT, right: CHEVRON_RIGHT } }
  data.lessons ??= []
  const page = onPracticePage ? practiceView(context, data.user.name) : onStudyPage ? studyView(context, data) : onSchedulePage ?
    scheduleView(context, data, new URLSearchParams(location.search).get('lop')) :
    plannerView(context, { plan: plannerStore(data.user.name), classes: data.classes.filter(cls => !cls.archived),
      calendar: onCalendarPage, lessons: data.lessons })
  workspace(data.user, null, learningPage, heading, page)
}

async function classPage() {
  let data
  try { data = await call('GET', '/classes/' + classId) } catch (err) { return failed(err, classPage) }
  const cls = data.class, teacher = cls.manage
  document.documentElement.lang = ui
  document.title = cls.name
  const cards = data.boards.map(b => tile({
    href: '/b/' + b.slug, title: b.title, glyph: b.columns.length ? GRID : BOOK, color: themeFor(b.color), meta: t('count', b.posts),
    badge: waitingTag(b.waiting)
  }))
  const heading = el('header', { className: 'class-heading' }, el('div', {}, el('p', { className: 'eyebrow' }, t('classroom')),
    el('h1', {}, cls.name), el('p', { className: 'heading-meta' }, t('boardCount', data.boards.length), ' · ', t(cls.archived ? 'archived' : 'activeClass'))),
    el('div', { className: 'row' }, !cls.archived && el('a', { className: 'btn', href: '/thoi-khoa-bieu?lop=' + cls.id }, t('studySchedule')),
      roleAction(teacher, t('instructors'), classInstructors(cls)),
      roleAction(cls.manageInstructors, t('editClass'), () => classForm(cls, classPage))))
  const activity = teacher ? el('section', { className: 'class-activity' }, el('h2', {}, t('classActivity')),
    el('dl', { className: 'class-metrics' }, Object.entries(data.activity).map(([key, value]) =>
      el('div', { 'data-metric': key }, el('dt', {}, t('classMetric_' + key)), el('dd', {}, value)))))
    : el('div', { className: 'row class-activity' }, lockedAction(t('classActivity')), lockedAction(t('downloadRoster')))
  const news = classNewsPanel({ el, ui, t, action, ask, form: openForm, field, check, call, refresh: classPage, glyphs: { plus: PLUS } }, data)
  workspace(data.user, cls, classPage, heading, news, activity, tileList(t('boards'), cards, t('searchBoards'), t(teacher ? 'noBoards' : 'noBoards2'),
    roleAction(teacher && !cls.archived, t('newBoard'), () => boardForm(null, b => { location.href = '/b/' + b.slug }, cls.id), 'main', PLUS)))
  if (/^#tin-\d+$/.test(location.hash)) document.getElementById(location.hash.slice(1))?.scrollIntoView()
}

const selectField = (name, items, selected, props = {}) => el('select', { className: 'field', name, ...props },
  items.map(([value, label]) => el('option', { value, selected: String(value) === String(selected) }, label)))

function sectionNav(label, items, active) {
  return el('nav', { className: 'section-nav', 'aria-label': label },
    items.map(([key, name, locked]) => locked ? lockedAction(name) :
      el('a', { href: '#' + key, 'aria-current': key === active ? 'page' : undefined }, name)))
}

function settingsForm(title, fields, save, label = t('save')) {
  const button = el('button', { type: 'submit', className: 'btn main' }, label)
  return el('form', { className: 'settings-panel', onsubmit: attempt(async e => {
    e.preventDefault()
    if (button.disabled) return
    button.disabled = true
    try { await save(new FormData(e.currentTarget)); toast(t('saved')) }
    finally { button.disabled = false }
  }) }, el('h2', {}, title), fields, el('div', { className: 'row' }, button))
}

function profilePanel({ profile, user }) {
  const avatars = [['', t('initial')], ...['🌱', '⭐', '📚', '💡', '☀️', '🌈'].map(mark => [mark, mark])]
  return settingsForm(t('profile'), [
    field(t('displayName'), el('input', { className: 'field', name: 'name', value: profile.name, maxLength: 40 })),
    field(t('avatar'), selectField('avatar', avatars, profile.avatar)),
    field(t('aboutMe'), el('textarea', { className: 'field', name: 'bio', value: profile.bio, maxLength: 240 })),
    el('dl', { className: 'account-details' }, el('dt', {}, t('name')), el('dd', {}, user.name),
      el('dt', {}, t('accountType')), el('dd', {}, t(user.role === 'gv' ? 'roleTeacher' : 'roleStudent')),
      user.schoolLevel && [el('dt', {}, t('schoolLevel')), el('dd', {}, t('schoolLevel_' + user.schoolLevel))])
  ], async data => {
    await call('PUT', '/account/profile', Object.fromEntries(data))
    await settingsPage()
  })
}

function preferencePanel(accessibility) {
  const switches = accessibility ? ['contrast', 'motion', 'shortcuts', 'manualToast'] : []
  const fields = accessibility ? switches.map(key => check(key, t(key), store.get(key) === 'on'))
    : [field(t('language'), selectField('language', Object.keys(WORDS).map(code => [code, LANG_NAMES[code]]), ui)),
      field(t('font'), selectField('font', [['thuong', t('fontPlain')], ['tay', t('fontHand')]], font))]
  return settingsForm(t(accessibility ? 'accessibility' : 'display'), fields, async form => {
    if (accessibility) {
      for (const key of switches) store.set(key, form.has(key) ? 'on' : 'off')
      for (const key of ['contrast', 'motion']) document.documentElement.dataset[key] = form.has(key) ? 'on' : 'system'
    } else {
      chooseLanguage(form.get('language'), () => {})
      chooseFont(form.get('font'), () => {})
    }
    await settingsPage()
  })
}

function notificationPanel({ entries, reminders }, { profile, user }) {
  const choices = [['approvalNotices', 1], ['commentNotices', 2], ['reactionNotices', 4], ['reviewNotices', 8]]
    .filter(([, bit]) => bit !== 8 || user.role === 'gv')
  const settings = settingsForm(t('notifyOptions'), choices.map(([key, bit]) =>
    check(key, t(key), (profile.notices & bit) !== 0)), async form => {
    const preferences = choices.reduce((mask, [key, bit]) => form.has(key) ? mask | bit : mask, 0)
    await call('PUT', '/account/notices', { preferences })
  })
  const unread = entries.some(entry => !entry.read)
  const date = Intl.DateTimeFormat(ui, { dateStyle: 'medium', timeStyle: 'short' })
  const list = el('section', { className: 'settings-panel' }, el('div', { className: 'section-bar' },
    el('h2', {}, t('notifications')),
    unread && action(t('markRead'), attempt(async () => { await call('PUT', '/account/notices', { through: entries[0].id }); await settingsPage() }))),
    entries.length ? el('ul', { className: 'notice-list' }, entries.map(entry => el('li', {},
      el('a', { href: '/b/' + entry.slug, className: entry.read ? 'notice' : 'notice unread' },
        el('strong', {}, t('notice_' + entry.kind)), el('span', {}, entry.title || entry.boardTitle),
        el('small', {}, date.format(entry.created))))))
      : el('p', { className: 'note' }, t('noNotices')))
  const archive = reminders.length && el('section', { className: 'settings-panel' },
    el('h2', {}, t('boardArchive')),
    el('ul', { className: 'notice-list' }, reminders.map(board => el('li', {},
      el('a', { href: '/b/' + board.slug, className: 'notice' },
        el('strong', {}, board.title), el('span', {}, t(board.days ? 'archiveInDays' : 'archiveDue', board.days)))))))
  return [archive || null, list, settings]
}

async function settingsPage() {
  const tabs = ['profile', 'display', 'password', 'notices', 'accessibility', 'activity']
  const key = tabs.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'profile'
  let data, entries
  try {
    data = await call('GET', '/account')
    if (key === 'notices') entries = await call('GET', '/account/notices')
  } catch (err) { return failed(err, settingsPage) }
  const contents = {
    profile: () => profilePanel(data),
    display: () => preferencePanel(false),
    password: () => [settingsForm(t('changePassword'), passwordFields(), async form => {
      await call('POST', '/password', { password: form.get('password'), next: form.get('next') })
      await settingsPage()
    }), el('div', { className: 'settings-panel' }, action(t('logout'), signOut))],
    notices: () => notificationPanel(entries, data),
    accessibility: () => preferencePanel(true),
    activity: () => el('section', { className: 'settings-panel' }, el('h2', {}, t('activity')),
      el('dl', { className: 'activity-grid' }, Object.entries(data.activity).map(([metric, value]) =>
        el('div', {}, el('dt', {}, t('metric_' + metric)), el('dd', {}, new Intl.NumberFormat(ui).format(value))))))
  }
  document.documentElement.lang = ui
  document.title = t('settings') + ' · ' + t('appName')
  const heading = el('header', { className: 'class-heading personal-heading' }, el('div', {},
    el('p', { className: 'eyebrow' }, t('school')), el('h1', {}, t('settings'))))
  workspace(data.user, null, settingsPage, heading,
    sectionNav(t('settings'), tabs.map(value => [value, t(value === 'notices' ? 'notifications' : value)]), key), contents[key]())
}

const boardTemplates = [
  { name: 'templateIdeas', color: 'tim', columns: ['columnQuestions', 'columnIdeas', 'columnActions'] },
  { name: 'templateReading', color: 'la', columns: ['columnBooks', 'columnNotes', 'columnQuestions'] },
  { name: 'templateTeams', color: 'suong', columns: ['columnPlans', 'columnWorking', 'columnDone'] },
  { name: 'templateExit', color: 'kem', columns: ['columnLearned', 'columnQuestions'] },
  { name: 'templateGallery', color: 'hong', columns: [] },
  { name: 'templateWords', color: 'suong', columns: ['columnWords', 'columnExamples'] }
]

async function createFromLibrary(preset) {
  const { classes } = await call('GET', '/home')
  const options = classes.filter(c => !c.archived).map(c => [c.id, c.name])
  if (!options.length) {
    classForm(null, c => boardForm(null, created => { location.href = '/b/' + created.slug }, c.id, preset))
    return
  }
  openForm(t('newBoard'), [field(t('className'), selectField('classId', options, options[0][0]))], t('nextStep'), form => {
    boardForm(null, board => { location.href = '/b/' + board.slug }, +form.get('classId'), preset)
  })
}

function templateCards() {
  return boardTemplates.map(({ name, color, columns }) => {
    const preset = { title: t(name), color, columns: columns.map(key => t(key)) }
    return tile({ title: preset.title, glyph: BOOK, color, meta: t(columns.length ? 'groups' : 'grid'),
      controls: el('div', { className: 'tile-controls' }, action(t('useTemplate'), attempt(() => createFromLibrary(preset)))) })
  })
}

function libraryTile(board, folders) {
  const update = data => attempt(async () => {
    await call('PUT', '/library/boards/' + board.slug, data)
    await libraryPage()
  })
  const restore = attempt(async () => {
    await call('POST', '/library/boards/' + board.slug + '/restore', {})
    await libraryPage()
    toast(t('restored'))
  })
  const controls = board.trashed ? [action(t('restore'), restore)] : [
    action(t(board.favorite ? 'unfavorite' : 'favorite'), update({ favorite: !board.favorite }), '', HEART),
    folders.length > 0 && action(t('moveFolder'), () => openForm(t('moveFolder'), [
      field(t('folderName'), selectField('folder', [['', t('noFolder')], ...folders.map(f => [f.id, f.name])], board.folder ?? ''))
    ], t('save'), form => update({ folder: Number(form.get('folder')) || null })()))
  ]
  return tile({ href: board.trashed ? null : '/b/' + board.slug, title: board.title, color: themeFor(board.color), meta: board.className, glyph: BOOK,
    badge: (board.onDrive || board.due) && el('span', { className: 'tag' }, t(board.onDrive ? 'remoteArchive' : 'boardArchive')),
    controls: el('div', { className: 'tile-controls' }, controls) })
}

async function libraryPage() {
  let data
  try { data = await call('GET', '/library') } catch (err) { return failed(err, libraryPage) }
  const teacher = data.user.role === 'gv'
  const groups = ['recent', 'created', 'shared', 'favorites', 'trash', 'templates']
  const navigation = [...groups.map(key => [key, t(key), !teacher && ['created', 'trash', 'templates'].includes(key)]),
    ...data.folders.map(folder => ['folder-' + folder.id, folder.name])]
  const selected = location.hash.slice(1)
  const [group, title] = navigation.find(([key, , locked]) => key === selected && !locked) ?? navigation[0]
  const pick = { recent: b => b.seen, created: b => b.mine, shared: b => !b.mine, favorites: b => b.favorite }
  const active = data.boards.filter(b => group === 'trash' ? b.trashed : !b.trashed && (pick[group]?.(b) ?? group === 'folder-' + b.folder))
  if (group === 'trash') active.sort((a, b) => b.trashed - a.trashed)
  const cards = group === 'templates' ? templateCards() : active.map(b => libraryTile(b, data.folders))
  document.documentElement.lang = ui
  document.title = t('library') + ' · ' + t('appName')
  const heading = el('header', { className: 'class-heading personal-heading' }, el('div', {},
    el('p', { className: 'eyebrow' }, t('school')), el('h1', {}, t('library'))),
    roleAction(teacher, t('newBoard'), attempt(() => createFromLibrary()), 'main', PLUS))
  const folder = action(t('newFolder'), () => openForm(t('newFolder'), [
    field(t('folderName'), input({ name: 'name', maxLength: 60 }))
  ], t('save'), async form => {
    const created = await call('POST', '/library/folders', { name: form.get('name') })
    const hash = '#folder-' + created.id
    if (location.hash === hash) await libraryPage()
    else location.hash = hash
  }), '', FOLDER)
  workspace(data.user, null, libraryPage, heading,
    sectionNav(t('library'), navigation, group), tileList(title, cards, t('searchBoards'), t('emptyLibrary'), folder))
}

/* Bảng */
let state = null, filter = 'all', attachmentsOnly = false
const POST_ORDERS = ['newest', 'oldest', 'popular']
let postOrder = store.get('postOrder')
if (!POST_ORDERS.includes(postOrder)) postOrder = 'newest'

// Thu nhỏ và vẽ lại ảnh ngay trên máy học sinh: nhẹ hơn, và bỏ luôn vị trí GPS.
async function shrink(file) {
  let bitmap
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { throw Error('e_image') }
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = el('canvas', { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) })
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', .85)
}

// Khách chỉ xem. Đăng nhập ngay trên bảng rồi làm tiếp việc đang định làm.
function withUser(work) {
  if (state.user) return work()
  openForm(t('login'), [loginFields(), el('small', {}, t('student'))], t('go'), async form => {
    await logIn(form)
    await refresh()
    if (!state.member) throw Error('e_notMember')
    setTimeout(work)
  })
}

function feedbackNote(note) {
  return note && el('aside', { className: 'feedback' }, el('strong', {}, t('feedback')), el('p', { className: 'words' }, note))
}

const megabytes = size => (size / 1e6).toFixed(1)

function mediaPreview(file, notes, signal) {
  const src = URL.createObjectURL(file), tag = file.type.startsWith('video/') ? 'video' : 'audio'
  signal.addEventListener('abort', () => URL.revokeObjectURL(src), { once: true })
  return [el(tag, { src, controls: true, playsInline: true }),
    el('p', { dir: 'auto' }, file.name), ...notes.map(note => el('p', { role: 'status' }, note))]
}

// Hiện tiến trình trong lúc nén. Bấm Hủy thì bỏ tệp, bài đang viết vẫn còn.
async function compressInto(preview, chosen, signal, cancel) {
  const bar = el('progress', { max: 1, value: 0, 'aria-label': t('compressing') }), warning = el('p')
  if (chosen.size > FILE_LIMIT) preview.replaceChildren(el('p', { role: 'status' }, t('compressNotice', megabytes(chosen.size))), warning, bar, action(t('cancel'), cancel))
  const { file, big, kept } = await prepareMedia(chosen, {
    signal, onProgress: value => { bar.value = value }, onPlan: ({ blurry }) => { if (blurry) warning.textContent = t('compressLong') }
  })
  return { file, notes: [big && t('compressDone', megabytes(file.size)), warning.textContent, kept && t('detailsKept')].filter(Boolean) }
}

function postForm(post, column = 0) {
  const { board } = state
  const p = post ?? { title: '', body: '', pen: store.get('pen:' + state.user.name) ?? '', lang: store.get('lang') ?? ui, link: '', paper: 0, col: column, image: null }
  const resubmitting = post?.feedback && !state.teacher
  let picture, media, removeMedia = false, selection = 0, working = false, job
  const preview = el('div', { className: 'media-preview' }), pick = el('span')
  const showFile = (src, name) => {
    preview.replaceChildren(...src ? [el('img', { src, alt: '' })] : name ? [el('p', { dir: 'auto' }, name)] : [])
    pick.textContent = t(src || name ? 'changeMedia' : 'attachMedia')
    drop.hidden = !src && !name
  }
  const drop = action(t('dropMedia'), () => {
    selection++
    job?.abort()
    working = false
    picture = null
    media = undefined
    removeMedia = true
    showFile()
  })
  const file = el('input', {
    type: 'file', accept: 'image/*,.mp4,.m4v,.webm,.mov,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac',
    onchange: async () => {
      const [chosen] = file.files
      file.value = ''
      if (!chosen) return
      const version = ++selection
      job?.abort()
      job = new AbortController()
      working = true
      try {
        if (chosen.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|avif|bmp|heic|heif)$/i.test(chosen.name)) {
          if (/\.svg$/i.test(chosen.name) || chosen.type === 'image/svg+xml') throw Error('e_image')
          const src = await shrink(chosen)
          if (version !== selection) return
          picture = src
          media = undefined
          removeMedia = true
          showFile(src)
        } else {
          const made = await compressInto(preview, chosen, job.signal, () => drop.click())
          if (version !== selection) return
          picture = null
          media = made.file
          removeMedia = false
          showFile(null, media.name)
          preview.replaceChildren(...mediaPreview(media, made.notes, job.signal))
        }
      } catch (err) {
        if (version !== selection) return
        showFile(picture ?? (removeMedia || media ? null : p.image?.src), media?.name ?? (removeMedia ? null : p.media?.name))
        toast(t(err.message))
      }
      finally { if (version === selection) working = false }
    }
  })
  showFile(p.image?.src, p.media?.name)
  const dialog = openForm(post ? t('edit') : t('write'), [
    feedbackNote(p.feedback),
    field(t('postTitle'), el('input', { className: 'field', name: 'title', dir: 'auto', maxLength: 120, value: p.title })),
    field(t('postBody'), el('textarea', { className: 'field tall', name: 'body', dir: 'auto', maxLength: 10000, value: p.body })),
    field(t('lang'), el('select', { className: 'field', name: 'lang' }, el('option', { value: '' }, t('chooseLang')),
      Object.entries(LANG_NAMES).map(([code, name]) => el('option', { value: code, selected: code === p.lang }, name)))),
    preview, el('div', { className: 'row' }, el('label', { className: 'btn pick' }, pick, file), drop), el('small', {}, t('mediaHelp'), ' ', t('mediaCompress')),
    el('div', { className: 'two' },
      field(t('pen'), el('input', { className: 'field', name: 'pen', dir: 'auto', maxLength: 40, autocomplete: 'off', value: p.pen }), t('penHelp')),
      board.columns.length ? field(t('column'), el('select', { className: 'field', name: 'col' }, board.columns.map((name, i) => el('option', { value: i, selected: i === p.col }, name)))) : null),
    field(t('link'), el('input', { className: 'field', name: 'link', inputMode: 'url', maxLength: 500, autocomplete: 'off', value: p.link })),
    swatches(t('paper'), 'paper', [0, 1, 2, 3, 4, 5].map(i => [String(i), 'p' + i]), String(p.paper)),
    !state.teacher && el('small', {}, t(board.review || resubmitting ? 'afterReview' : 'atOnce'))
  ], t(resubmitting ? 'resubmit' : post ? 'save' : 'send'), async data => {
    if (working) throw Error('e_wait')
    const value = {
      lang: data.get('lang'), title: data.get('title'), body: data.get('body'), pen: data.get('pen'), link: data.get('link'),
      paper: +data.get('paper'), col: +(data.get('col') ?? 0), image: picture && picture.slice(picture.indexOf(',') + 1), removeMedia
    }
    const upload = media && new FormData()
    if (upload) {
      upload.append('post', JSON.stringify(value))
      upload.append('media', media)
    }
    const result = await call(post ? 'PUT' : 'POST', post ? '/posts/' + post.id : `/boards/${slug}/posts`, upload || value)
    store.set('pen:' + state.user.name, value.pen)
    store.set('lang', value.lang)
    await refresh()
    setTimeout(() => toast(t(state.teacher && post ? 'saved' : !result.approved ? 'sentReview' : post ? 'saved' : 'sent')))
  })
  dialog.addEventListener('close', () => job?.abort(), { once: true })
}

function player(media) {
  if (!media) return null
  const tag = media.type.startsWith('video/') ? 'video' : 'audio'
  return el('div', { className: 'attachment' }, el(tag, { src: media.src, controls: true, preload: 'none', playsInline: true, 'aria-label': media.name }),
    el('a', { className: 'link', href: media.src, download: media.name, dir: 'auto' }, media.name))
}
const linkLine = p => p.link && el('a', { className: 'link', href: p.link, target: '_blank', rel: 'noopener noreferrer nofollow' }, new URL(p.link).hostname)
let reading = null // bài đang mở và cách tải lại bình luận của nó
const COMMENT_EMOJIS = ['😀', '😊', '😂', '🤔', '👍', '👏', '🙌', '❤️', '💜', '🎉', '✨', '💡', '📚', '✅', '🌱', '⭐']

function emojiPicker(body) {
  const trigger = el('summary', { className: 'btn emoji-trigger' }, icon(SMILE), t('commentEmoji'))
  const panel = el('div', { className: 'emoji-options' }, COMMENT_EMOJIS.map(emoji => el('button', {
    type: 'button', onclick: () => {
      const { selectionStart: start, selectionEnd: end } = body
      if (body.value.length - (end - start) + emoji.length > body.maxLength) {
        toast(t('e_long'))
        return
      }
      body.setRangeText(emoji, start, end, 'end')
      picker.open = false
      body.focus()
    }
  }, emoji)))
  const picker = el('details', { className: 'emoji-picker', onkeydown: e => {
    if (e.key === 'Escape' && picker.open) {
      e.preventDefault()
      picker.open = false
      trigger.focus()
    }
  } }, trigger, panel)
  return picker
}

function commentBox(p) {
  const list = el('ul', { className: 'people' })
  const load = async () => {
    const { comments } = await call('GET', state.archive ? `/archive/${slug}/posts/${p.id}/comments` : `/posts/${p.id}/comments`)
    list.replaceChildren(...comments.length ? comments.map(c => el('li', {}, el('b', { dir: 'auto' }, c.pen), c.author && el('small', {}, ' · ' + t('account', c.author)),
      el('p', { className: 'words', dir: 'auto' }, c.body),
      c.edit && el('div', { className: 'do' }, el('button', { onclick: () => ask(t('removeCommentAsk'), t('remove'), async () => { await call('DELETE', '/comments/' + c.id); await load() }) }, t('remove')))))
      : [el('li', {}, t('noComments'))])
  }
  // Khách đăng nhập xong thì mở lại bài để có ô viết.
  const body = el('textarea', { className: 'field', name: 'body', dir: 'auto', maxLength: 500 })
  const sendComment = el('button', { type: 'submit', className: 'btn main' }, t('send'))
  const form = !state.user ? el('button', { className: 'btn', onclick: () => withUser(() => { document.querySelector('dialog.read')?.close(); readPost(p) }) }, t('comment'))
    : el('form', {
      className: 'say', noValidate: true, onsubmit: async e => {
        e.preventDefault()
        if (sendComment.disabled) return
        const data = new FormData(form)
        sendComment.disabled = true
        try {
          await call('POST', `/posts/${p.id}/comments`, { body: data.get('body'), pen: data.get('pen') })
          store.set('pen:' + state.user.name, data.get('pen'))
          if (body.value === data.get('body')) body.value = ''
          await load()
        } catch (err) { toast(t(err.message)) }
        sendComment.disabled = false
      }
    }, field(t('comment'), body),
    field(t('pen'), el('input', { className: 'field', name: 'pen', dir: 'auto', maxLength: 40, autocomplete: 'off', value: store.get('pen:' + state.user.name) ?? '' }), t('penHelp')),
    el('div', { className: 'row' }, sendComment, emojiPicker(body)))
  const canSay = !state.archive && (state.teacher ||
    (state.board.open && state.board.comments && (state.member || !state.user) && state.permissions.comment))
  return { load, node: el('section', { className: 'comments' }, el('h3', {}, t('comments')), list, canSay ? form : state.user && lockedAction(t('comment'))) }
}
/* Dịch tự động: máy chủ dịch nếu có khóa Google, không thì nhờ trình duyệt dịch ngay trên máy. */
let target = store.get('dich') // null: chưa chọn, '': không dịch
const done = new Map(), failedKeys = new Set(), originals = new Set(), engines = new Map()
const goal = () => target ?? ''
const keyOf = p => [p.id, goal(), p.lang, p.title, p.body].join('|')
const wants = p => goal() && p.lang !== goal() && (p.title || p.body)
// Bài như người xem đang thấy: bản dịch nếu có, không thì bản gốc.
function view(p) {
  const found = wants(p) && !originals.has(p.id) && done.get(keyOf(p))
  return found ? { ...p, ...found, lang: goal() } : p
}
const translatedLine = p => wants(p) && done.has(keyOf(p)) && el('p', { className: 'from' }, !originals.has(p.id) && t('translated', LANG_NAMES[p.lang]) + ' · ',
  el('button', { type: 'button', onclick: () => { originals.has(p.id) ? originals.delete(p.id) : originals.add(p.id); drawBoard(); if (reading?.id === p.id) { document.querySelector('dialog.read').close(); readPost(p) } } },
    t(originals.has(p.id) ? 'showTranslated' : 'original')))
// Trình duyệt chỉ cho tải gói ngôn ngữ ngay sau một cú bấm, nên lỗi không được nhớ lại ở đây.
function engine(from, to) {
  const key = from + '|' + to
  if (!engines.has(key)) {
    const pair = { sourceLanguage: from, targetLanguage: to }
    engines.set(key, (async () => {
      if (from === 'other' || await Translator.availability(pair) === 'unavailable') throw Error('e_trLang')
      return Translator.create(pair)
    })())
    engines.get(key).catch(() => engines.delete(key))
  }
  return engines.get(key)
}
async function translateOne(p, to) {
  if (state.translate) return call('POST', `/posts/${p.id}/translation/${to}`)
  const tool = await engine(p.lang, to)
  // Dịch từng dòng để giữ nguyên cách xuống dòng của bài.
  const each = async text => {
    const lines = []
    for (const line of text.split('\n')) lines.push(line.trim() ? await tool.translate(line) : '')
    return lines.join('\n')
  }
  return { title: await each(p.title), body: await each(p.body) }
}
let translatingNow = false
async function translateAll() {
  if (translatingNow || !goal()) return
  if (!state.translate && !('Translator' in self)) return
  translatingNow = true
  const missing = new Set()
  let other = ''
  const next = () => state.posts.find(p => wants(p) && !done.has(keyOf(p)) && !failedKeys.has(keyOf(p)) && !busy.has(keyOf(p)))
  const busy = new Set()
  const worker = async () => {
    for (let p; (p = next());) {
      const key = keyOf(p), to = goal()
      busy.add(key)
      try {
        done.set(key, await translateOne(p, to))
        redraw()
      } catch (err) {
        failedKeys.add(key)
        if (err.message === 'e_trLang') missing.add(LANG_NAMES[p.lang])
        else other = err.message.startsWith('e_') ? err.message : 'e_tr'
      }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  translatingNow = false
  if (other) toast(t(other))
  else if (missing.size) toast(t('e_trLang', [...missing].join(', ')))
}
let redrawTimer
function redraw() {
  clearTimeout(redrawTimer)
  redrawTimer = setTimeout(() => { if (composing) waitingDraw = true; else drawBoard() }, 120)
}
const translateMenu = () => menu('dich', t('translate'), goal() ? `${t('translate')}: ${LANG_NAMES[goal()]}` : t('translate'),
  [['', t('noTranslate')], ...Object.entries(LANG_NAMES).filter(([code]) => code !== 'other')], goal(), key => {
    if (key && !state.translate && !('Translator' in self)) return toast(t('e_trNone'))
    target = key
    store.set('dich', key)
    failedKeys.clear()
    originals.clear()
    // Gọi ngay trong cú bấm để trình duyệt cho phép tải gói ngôn ngữ.
    if (key && !state.translate) for (const from of new Set(state.posts.filter(wants).map(p => p.lang))) engine(from, key).catch(() => {})
    drawBoard()
  })

const postHash = post => '#bai-' + post.id + '-' + post.created

function openLinkedPost() {
  if (!/^#bai-\d+-\d+$/.test(location.hash)) return
  const post = state.posts.find(p => p.approved && postHash(p) === location.hash)
  if (!post) return toast(t('e_missing'))
  document.querySelector('dialog.read[open]')?.close()
  readPost(post)
}

async function copyPostLink(post) {
  const url = new URL(location.pathname + postHash(post), location.origin).href
  try {
    await navigator.clipboard.writeText(url)
    toast(t('copied'))
  } catch {
    const field = el('input', { className: 'field', readOnly: true, value: url, 'aria-label': t('copyPostLink') })
    const dialog = openDialog('edit', el('h2', {}, t('copyPostLink')), field,
      el('div', { className: 'row' }, action(t('close'), () => dialog.close())))
    field.select()
  }
}

function readPost(raw) {
  const p = view(raw)
  const talk = p.approved && (state.board.comments || p.comments > 0) ? commentBox(p) : null
  const dialog = openDialog('read p' + p.paper, p.image && el('img', { src: p.image.src, alt: '', width: p.image.width, height: p.image.height }),
    el('h2', { lang: p.lang, dir: 'auto' }, p.title || t('noTitle')), p.body && el('p', { className: 'text', lang: p.lang, dir: 'auto' }, p.body), translatedLine(raw), linkLine(p), player(p.media),
    el('p', {}, `${p.pen} · ${LANG_NAMES[raw.lang]}`), feedbackNote(p.feedback), talk?.node, el('div', { className: 'row' },
      p.approved && action(t('copyPostLink'), () => copyPostLink(p), '', LINK),
      action(t('close'), () => dialog.close())))
  // Mở từ đầu bài, không nhảy xuống ô bình luận.
  dialog.tabIndex = -1
  dialog.focus()
  dialog.scrollTop = 0
  if (!talk) return
  attempt(talk.load)()
  reading = talk
  talk.id = p.id
  dialog.addEventListener('close', () => { if (reading === talk) reading = null })
}
function returnPost(post) {
  openForm(t('returnPost'), [field(t('feedback'), el('textarea', { className: 'field', name: 'note', maxLength: 1000 }))],
    t('returnPost'), async form => {
      await call('POST', `/posts/${post.id}/return`, { note: form.get('note') })
      await refresh()
      setTimeout(() => toast(t('returnedNotice')))
    })
}

function card(raw) {
  const p = view(raw)
  const act = (path, method = 'POST') => attempt(async () => { await call(method, `/posts/${p.id}${path}`); await refresh() })
  const text = p.body && el('p', { className: 'text', lang: p.lang, dir: 'auto' }, p.body)
  const node = el('article', { className: 'card p' + p.paper + (p.approved ? '' : ' private-post'), 'data-id': p.id },
    p.image && el('button', { className: 'card-picture', type: 'button', 'aria-label': p.title || t('more'), onclick: () => readPost(raw) },
      el('img', { src: p.image.src, alt: '', width: p.image.width, height: p.image.height, loading: 'lazy' })),
    el('div', { className: 'in' },
      el('div', { className: 'by' }, el('span', { className: 'by-avatar', 'aria-hidden': 'true' }, [...p.pen][0]?.toUpperCase()),
        el('span', {}, el('b', { dir: 'auto' }, p.pen), el('small', {}, LANG_NAMES[raw.lang]), p.author && el('small', {}, t('account', p.author)))),
      !p.approved && el('span', { className: 'tag' }, t(p.feedback ? 'returned' : 'pending')),
      p.approved && p.pinned && el('span', { className: 'tag' }, t('pinned')),
      p.title && el('h3', { lang: p.lang, dir: 'auto' }, p.title), text,
      text && el('button', { className: 'more', hidden: true, onclick: () => readPost(raw) }, t('more')), translatedLine(raw), linkLine(p), player(p.media),
      feedbackNote(p.feedback)),
    p.approved && el('div', { className: 'engagement' },
      state.user && !state.archive && (!state.member || !state.permissions.react)
        ? lockedAction(t('love'), 'reaction')
        : el(state.archive ? 'span' : 'button', { className: 'heart', 'aria-pressed': String(p.loved), 'aria-label': `${t('love')} (${p.hearts})`, onclick: !state.archive && (() => withUser(act('/heart'))) }, icon(HEART), p.hearts),
      !(state.board.comments || p.comments > 0) && state.user && lockedAction(t('comment'), 'reaction'),
      (state.board.comments || p.comments > 0) && el('button', { className: 'reaction', 'aria-label': `${t('comments')} (${p.comments})`, onclick: () => readPost(raw) }, icon(CHAT), p.comments),
      state.user && !state.archive && el('button', { type: 'button', className: 'reaction bookmark-post',
        'aria-pressed': String(p.saved), 'aria-label': t('savePost'), title: t(p.saved ? 'unsavePost' : 'savePost'),
        onclick: attempt(async () => { await call('PUT', `/posts/${p.id}/saved`, { saved: !p.saved }); await refresh() })
      }, icon(BOOKMARK)),
      el('button', { type: 'button', className: 'reaction', 'aria-label': t('copyPostLink'), title: t('copyPostLink'),
        onclick: () => copyPostLink(p)
      }, icon(LINK))),
    p.edit && el('div', { className: 'do' },
      state.teacher && !p.approved && !p.feedback && el('button', { className: 'ok', onclick: act('/approve') }, t('approve')),
      state.teacher && p.canReturn && el('button', { onclick: () => returnPost(raw) }, t('returnPost')),
      p.edit && roleAction(state.teacher || state.permissions.post, t('edit'), () => postForm(raw)),
      state.teacher && p.approved && el('button', { onclick: act('/pin') }, t(p.pinned ? 'unpin' : 'pin')),
      p.edit && el('button', { onclick: () => ask(t('removeAsk'), t('remove'), async () => { await call('DELETE', '/posts/' + p.id); await refresh() }) }, t('remove'))))
  return node
}

function shareBoard() {
  const url = location.origin + '/b/' + slug
  const qr = qrcode(0, 'M')
  qr.addData(url)
  qr.make()
  const box = el('div', { className: 'qr' })
  box.innerHTML = qr.createSvgTag({ scalable: true, margin: 2 })
  const input = el('input', { className: 'field', readOnly: true, value: url, 'aria-label': t('share'), onfocus: () => input.select() })
  const dialog = openDialog('edit', el('h2', {}, t('share')), box, input, el('p', {}, t('shareHelp')), el('div', { className: 'row' },
    el('button', { className: 'btn main', onclick: async () => { try { await navigator.clipboard.writeText(url); toast(t('copied')) } catch { input.focus() } } }, t('copy')),
    el('button', { className: 'btn', onclick: () => dialog.close() }, t('close'))))
}

// Trình chiếu từng bài, dùng phím mũi tên hoặc hai nút.
function slideshow(posts) {
  if (!posts.length) return toast(t('nothing'))
  let at = 0
  const stage = el('div', { className: 'stage' }), count = el('span')
  const go = step => {
    at = Math.max(0, Math.min(posts.length - 1, at + step))
    const raw = posts[at], p = view(raw)
    stage.replaceChildren(...[p.image && el('img', { src: p.image.src, alt: '' }), player(p.media), el('div', {}, p.title && el('h2', { lang: p.lang, dir: 'auto' }, p.title),
      p.body && el('p', { className: 'text', lang: p.lang, dir: 'auto' }, p.body), el('p', {}, `${p.pen} · ${LANG_NAMES[raw.lang]}`, p !== raw && ` · ${t('translated', LANG_NAMES[raw.lang])}`))].filter(Boolean))
    stage.scrollTop = 0
    dialog.className = 'slides p' + p.paper
    count.textContent = `${at + 1} / ${posts.length}`
    back.disabled = at === 0
    next.disabled = at === posts.length - 1
    // Nút vừa bị khóa thì mất tiêu điểm, phím mũi tên sẽ không còn tác dụng.
    if (!dialog.contains(document.activeElement) || document.activeElement.disabled) dialog.focus()
  }
  const back = el('button', { className: 'btn', onclick: () => go(-1) }, t('prev')), next = el('button', { className: 'btn', onclick: () => go(1) }, t('next'))
  const dialog = openDialog('slides', stage, el('div', { className: 'row' }, back, count, next, el('button', { className: 'btn', onclick: () => dialog.close() }, t('close'))))
  dialog.tabIndex = -1
  dialog.focus()
  dialog.onkeydown = e => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1) }
  go(0)
}
async function printBoard() {
  // Ảnh tải chậm phải xong trước khi in.
  const images = [...document.querySelectorAll('.card img')]
  for (const img of images) img.loading = 'eager'
  await Promise.all(images.map(img => img.decode().catch(() => {})))
  print()
}
const copyBoard = attempt(async () => {
  const classes = (await call('GET', '/home')).classes.filter(c => !c.archived)
  openForm(t('copyBoard'), [field(t('className'), el('select', { className: 'field', name: 'class' }, classes.map(c => el('option', { value: c.id }, c.name))), t('copyBoardHelp'))],
    t('makeCopy'), async form => { location.href = '/b/' + (await call('POST', `/boards/${slug}/copy`, { class: +form.get('class') })).slug })
})

// Tìm bằng cách ẩn thẻ, không vẽ lại, để không làm hỏng bộ gõ tiếng Việt và tiếng Hàn.
let query = '', composing = false, waitingDraw = false
const plain = s => s.normalize('NFC').toLowerCase()
function applySearch() {
  const words = plain(query).split(/\s+/).filter(Boolean)
  let left = 0
  for (const p of state.posts) {
    const node = document.querySelector(`.card[data-id="${p.id}"]`)
    if (!node) continue
    const all = plain([p.title, p.body, p.pen, view(p).title, view(p).body].join(' '))
    node.hidden = !words.every(w => all.includes(w))
    if (!node.hidden) left++
  }
  const none = document.getElementById('khong-thay')
  none.hidden = !words.length || left > 0
}

let lanes = 0
const laneCount = () => Math.max(1, Math.min(5, Math.floor((innerWidth - 40) / 285)))
const startPost = column => withUser(() => postForm(null, column))

function archiveDialog() {
  const path = '/boards/' + slug + '/archive'
  const setConsent = approved => attempt(async () => {
    await call('POST', path + '/consent', { approved })
    dialog.close()
    await refresh()
    archiveDialog()
  })
  const release = () => ask(t('archiveReleaseAsk'), t('archiveRelease'), async () => {
    await call('POST', path, { approved: true })
    location.reload()
  })
  const status = el('p', { role: 'status' })
  const keep = attempt(async () => {
    let folder
    try { folder = await pickFolder() } catch (err) {
      if (err.name === 'AbortError') return
      throw Error('e_folder')
    }
    save.disabled = true
    try {
      const count = await saveFolder(folder, '/api' + path + '/zip?lang=' + ui, n => { status.textContent = t('savingFolder', n) })
      status.textContent = t('savedFolder', count)
    } catch (err) {
      status.textContent = t(Object.hasOwn(WORDS[ui], err.message) ? err.message : 'e_folder')
    } finally { save.disabled = false }
  })
  const save = action(t('saveFolder'), keep, 'main')
  const dialog = openDialog('edit', el('h2', {}, t('boardArchive')),
    el('p', {}, t(state.archiveConsent ? 'archiveWhere' : 'archiveConsentText')),
    state.archiveConsent && el('code', {}, state.archiveFolder + '/' + slug + '.sqlite'),
    state.archiveConsent && el('div', { className: 'row' },
      el('a', { className: 'btn', href: '/api' + path + '/zip?lang=' + ui }, t('downloadBundle')),
      el('a', { className: 'btn', href: '/api' + path }, t('downloadSnapshot')),
      !state.archive && state.archiveReady && action(t('archiveRelease'), release),
      !state.archive && action(t('withdrawConsent'), setConsent(false))),
    state.archiveConsent && canPickFolder && [el('p', {}, t('saveFolderHelp')), save],
    state.archiveConsent && status,
    state.archiveConsent && !state.archiveReady && el('p', {}, t('e_archiveSetup')),
    el('div', { className: 'row' },
      !state.archiveConsent && action(t('archiveApprove'), setConsent(true), 'main'),
      action(t('close'), () => dialog.close())))
}

function boardHeading(board, user, teacher, shown, canPost) {
  const actions = el('div', { className: 'row board-actions' },
    action(t('share'), shareBoard),
    user && action(t(state.favorite ? 'unfavorite' : 'favorite'), attempt(async () => {
      await call('PUT', '/library/boards/' + slug, { favorite: !state.favorite })
      await refresh()
    }), '', HEART),
    user && roleAction(teacher && !state.archive, t('settings'), () => boardForm(board, refresh)),
    user && roleAction(state.archiveManager, t('boardArchive'), archiveDialog),
    menu('them', t('more2'), icon(DOTS), [['show', t('show')], ['print', t('print')], ...teacher ? [['copy', t('copyBoard')]] : []], null,
      key => ({ show: () => slideshow(shown.filter(p => p.approved)), print: printBoard, copy: copyBoard })[key]()),
    !user && action(t('login'), () => withUser(() => {})),
    (canPost || user) && roleAction(canPost, t('write'), () => startPost(0), 'main', PLUS))
  const trail = el('nav', { className: 'trail', 'aria-label': t('classroom') },
    el('a', { href: '/' }, t('home')), state.class && ['/', el('a', { href: '/lop/' + state.class.id }, state.class.name)])
  return el('header', { className: 'board-heading' }, trail,
    el('div', { className: 'top' }, el('div', {}, el('h1', {}, board.title), board.about && el('p', {}, board.about)), actions),
    el('div', { className: 'board-meta' }, icon(board.public ? GLOBE : LOCK), t(board.public ? 'linkAccess' : 'classOnly'),
      ' · ', t(state.archive ? 'remoteArchive' : board.open ? 'open' : 'closed')),
    state.archiveManager && state.archiveDue && el('p', { className: 'note' }, t('archiveDue')))
}

let previewTheme = null

function chooseBoardTheme() {
  const applyPreview = theme => {
    previewTheme = theme
    const board = document.querySelector('.board')
    if (board) board.dataset.theme = theme ?? themeFor(state.board.color)
  }
  const dialog = openForm(t('changeBoardBackground'), [themeField(state.board.color, applyPreview)],
    t('save'), async data => {
      await call('PATCH', '/boards/' + slug, { color: data.get('color') })
      await refresh()
    })
  dialog.classList.add('board-theme-dialog')
  dialog.addEventListener('close', () => applyPreview(null), { once: true })
}

function boardToolbar(posts, codes, waiting, pick) {
  const tab = (key, label) => el('button', {
    type: 'button', id: 'view-' + key, className: 'btn', 'aria-pressed': String(filter === key),
    onclick: () => { pick(key); document.getElementById('view-' + key)?.focus() }
  }, label)
  return el('div', { className: 'filter' },
    el('div', { className: 'row board-views' },
      tab('all', t('all')),
      state.user && tab('mine', t('myPosts')),
      state.user && !state.archive && tab('saved', t('savedPosts')),
      state.teacher && waiting > 0 && tab('waiting', t('onlyWaiting') + ' (' + waiting + ')'),
      state.user && !state.teacher && lockedAction(t('onlyWaiting'))),
    el('div', { className: 'row board-tools' },
      state.user && roleAction(state.teacher && !state.archive, t('changeBoardBackground'), chooseBoardTheme),
      posts.length > 0 && el('label', { className: 'list-search' }, icon(SEARCH), el('input', {
        id: 'tim', type: 'search', className: 'field', placeholder: t('search'), 'aria-label': t('search'), value: query, oninput: e => { query = e.target.value; applySearch() },
        oncompositionstart: () => { composing = true }, oncompositionend: () => { composing = false; if (waitingDraw) drawBoard() }
      })),
      posts.some(p => p.image || p.media) && el('button', {
        type: 'button', id: 'attachments-only', className: 'btn', 'aria-pressed': String(attachmentsOnly),
        onclick: () => { attachmentsOnly = !attachmentsOnly; drawBoard(); document.getElementById('attachments-only')?.focus() }
      }, t('postsWithFiles')),
      posts.length > 1 && menu('sap-xep', t('sortPosts'), t('sort_' + postOrder),
        POST_ORDERS.map(order => [order, t('sort_' + order)]), postOrder, order => {
          postOrder = order
          store.set('postOrder', order)
          drawBoard()
          document.querySelector('#sap-xep summary')?.focus()
        }),
      codes.length > 1 && menu('loc', t('postLang'), t('postLang') + ': ' + (LANG_NAMES[filter] ?? t('all')), [['all', t('all')], ...codes.map(c => [c, LANG_NAMES[c]])], filter, pick),
      posts.length > 0 && (state.translate || 'Translator' in self) && translateMenu()))
}

function drawBoard() {
  waitingDraw = false
  const { board, user, teacher, member, posts } = state
  document.documentElement.lang = ui
  document.title = board.title + ' · ' + t('appName')
  // Vẽ lại vẫn giữ nút đang chọn, để người dùng bàn phím không bị mất chỗ.
  const focused = document.activeElement?.closest?.('.card'), order = focused && [...focused.querySelectorAll('button')].indexOf(document.activeElement)
  const typing = document.activeElement?.id === 'tim' && [document.activeElement.selectionStart, document.activeElement.selectionEnd]
  const scrolled = document.querySelector('.wall.cols')?.scrollLeft
  const waiting = posts.filter(p => !p.approved && !p.feedback).length
  const codes = Object.keys(LANG_NAMES).filter(code => posts.some(p => p.lang === code))
  const available = ['all', ...(user ? ['mine'] : []), ...(user && !state.archive ? ['saved'] : []), ...(teacher && waiting ? ['waiting'] : []), ...codes]
  if (!available.includes(filter)) filter = 'all'
  if (!posts.some(p => p.image || p.media)) attachmentsOnly = false
  const matches = { all: () => true, mine: p => p.mine, saved: p => p.saved, waiting: p => !p.approved && !p.feedback }
  const matchesView = matches[filter] ?? (p => p.lang === filter)
  const dateOrder = (a, b) => (a.created - b.created || a.id - b.id) * (postOrder === 'oldest' ? 1 : -1)
  const shown = posts.filter(p => matchesView(p) && (!attachmentsOnly || p.image || p.media))
    .sort((a, b) => b.pinned - a.pinned || (postOrder === 'popular' ? b.hearts - a.hearts : 0) || dateOrder(a, b))
  lanes = laneCount()
  const columns = board.columns.length
  const canPost = !state.archive && (teacher || (board.open && (member || !user) && state.permissions.post)), pick = key => { filter = key; drawBoard() }
  const wall = el('div', { className: 'wall' + (columns ? ' cols' : '') },
    Array.from({ length: columns || lanes }, (_, i) => el('section', { className: 'lane' }, columns > 0 && el('header', { className: 'lane-head' },
      el('h2', {}, board.columns[i]), el('span', { className: 'lane-count' }, shown.filter(p => p.col === i).length)),
    columns > 0 && canPost && el('button', {
      className: 'column-add', type: 'button', 'aria-label': t('addHere', board.columns[i]), onclick: () => startPost(i)
    }, icon(PLUS)))))
  wall.style.setProperty('--n', lanes)
  const opened = document.querySelector('.menu[open]')?.id
  app.replaceChildren(siteBar(user, drawBoard), el('main', { className: 'board', 'data-theme': previewTheme ?? themeFor(board.color) },
    boardHeading(board, user, teacher, shown, canPost), boardToolbar(posts, codes, waiting, pick),
    !shown.length && el('p', { className: 'note' }, t(filter === 'saved' && !posts.some(p => p.saved) ? 'emptySavedPosts' : posts.length ? 'nothing' : canPost ? 'empty' : 'emptyClosed')),
    el('p', { className: 'note', id: 'khong-thay', hidden: true, role: 'status' }, t('nothing')),
    wall))
  const sections = [...wall.children], heights = sections.map(() => 0)
  for (const p of shown) {
    const node = card(p)
    // Xếp vào cột đang thấp nhất, bài mới luôn ở gần đầu bảng.
    const to = columns ? p.col : heights.indexOf(Math.min(...heights))
    sections[to].append(node)
    const text = node.querySelector('.text')
    if (text && text.scrollHeight > text.clientHeight + 2) node.querySelector('.more').hidden = false
    heights[to] += node.offsetHeight + 16
  }
  if (opened && document.getElementById(opened)) document.getElementById(opened).open = true
  applySearch()
  translateAll()
  if (typing) { const box = document.getElementById('tim'); box?.focus({ preventScroll: true }); box?.setSelectionRange(...typing) }
  if (scrolled) wall.scrollLeft = scrolled
  if (focused) document.querySelector(`.card[data-id="${focused.dataset.id}"]`)?.querySelectorAll('button')[order]?.focus({ preventScroll: true })
}
let latest = 0
async function refresh() {
  const turn = ++latest
  const data = await call('GET', '/boards/' + slug)
  if (turn !== latest) return
  state = data
  if (composing) waitingDraw = true
  else drawBoard()
  reading?.load().catch(() => {})
}
async function startBoard() {
  try { await refresh() } catch (err) { return failed(err, startBoard) }
  openLinkedPost()
  addEventListener('hashchange', openLinkedPost)
  document.fonts.addEventListener('loadingdone', () => { if (composing) waitingDraw = true; else drawBoard() })
  addEventListener('resize', () => { if (laneCount() !== lanes) drawBoard() })
  if (state.archive) return
  const live = new EventSource(`/api/boards/${slug}/live`)
  let lost = false, soon, polling
  const update = () => {
    clearTimeout(soon)
    soon = setTimeout(() => refresh().catch(err => {
      if ([401, 403, 404, 410].includes(err.status)) { clearInterval(polling); live.close(); location.reload() }
    }), 150)
  }
  live.onmessage = update
  live.onopen = () => { if (lost) { lost = false; clearInterval(polling); update() } }
  live.onerror = () => {
    if (lost) return
    lost = true
    toast(t('offline'))
    polling = setInterval(() => { if (!document.hidden) update() }, 15_000)
  }
  addEventListener('keydown', e => {
    if (store.get('shortcuts') !== 'on' || e.key.toLowerCase() !== 'c' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
      document.querySelector('dialog[open]') || document.activeElement?.closest('input, textarea, select, [contenteditable]')) return
    document.querySelector('.board-actions .main')?.click()
  })
}

if (slug) startBoard()
else if (classId) classPage()
else if (onSettingsPage) { addEventListener('hashchange', settingsPage); settingsPage() }
else if (onLibraryPage) { addEventListener('hashchange', libraryPage); libraryPage() }
else if (onPlannerPage || onCalendarPage || onSchedulePage || onStudyPage || onPracticePage) learningPage()
else home()
