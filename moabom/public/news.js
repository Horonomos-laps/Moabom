import { schoolDateLabel } from './today.js'

export function newsOnToday({ el, t, ui, icon, glyphs }, items) {
  if (!items.length) return null
  return el('section', { className: 'today-panel today-news' },
    el('div', { className: 'today-panel-head' }, el('h2', {}, t('newsTitle'))),
    el('ul', { className: 'today-list' }, items.map(item => el('li', {},
      el('a', { className: 'today-item', href: '/lop/' + item.classId + '#tin-' + item.id },
        el('span', { className: 'today-mark today-news-mark' }, icon(glyphs.notice)),
        el('span', { className: 'today-item-text' }, el('strong', { dir: 'auto' }, item.title),
          el('small', {}, item.className + ' · ' + schoolDateLabel(ui, item.created, { month: 'short', day: 'numeric' }))),
        icon(glyphs.arrow))))))
}

export function classNewsPanel(context, data) {
  const { el, ui, t, action, ask, form, field, check, call, refresh, glyphs } = context
  const { class: cls, news = [] } = data
  const editable = cls.manage && !cls.archived
  const path = '/classes/' + cls.id + '/news'
  function edit(item) {
    form(t(item ? 'newsEdit' : 'newsAdd'), [
      field(t('newsHeadline'), el('input', { className: 'field', name: 'title', maxLength: 100, value: item?.title ?? '' })),
      field(t('newsBody'), el('textarea', { className: 'field tall', name: 'body', maxLength: 3000, value: item?.body ?? '' })),
      check('pinned', t('newsPin'), !!item?.pinned)
    ], t('save'), async values => {
      await call(item ? 'PUT' : 'POST', item ? path + '/' + item.id : path, {
        title: values.get('title'), body: values.get('body'), pinned: values.has('pinned')
      })
      await refresh()
    }, item ? dialog => action(t('newsDelete'), () => ask(t('newsDeleteAsk', item.title), t('newsDelete'), async () => {
      await call('DELETE', path + '/' + item.id)
      dialog().close()
      await refresh()
    }), 'bad') : undefined)
  }

  return el('section', { className: 'class-news', id: 'thong-bao' },
    el('div', { className: 'section-bar' }, el('h2', {}, t('newsTitle')),
      editable && action(t('newsAdd'), () => edit(), 'main', glyphs.plus)),
    news.length ? el('ul', { className: 'class-news-list' }, news.map(item => {
      const id = 'tin-' + item.id
      return el('li', { id }, el('details', { open: location.hash === '#' + id },
        el('summary', {}, el('span', { className: 'news-summary' }, el('b', { dir: 'auto' }, item.title), item.pinned && el('span', { className: 'tag' }, t('studyPinned')),
          el('small', {}, schoolDateLabel(ui, item.created, { dateStyle: 'medium' })))),
        el('p', { className: 'news-body', dir: 'auto' }, item.body),
        editable && action(t('newsEdit'), () => edit(item))))
    })) : el('p', { className: 'today-empty' }, t('newsEmpty')))
}
