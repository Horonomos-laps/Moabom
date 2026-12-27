const starter = [
  ['수업', 'Tiết học'], ['복습', 'Ôn bài'], ['과제', 'Bài tập'],
  ['도서관', 'Thư viện'], ['필기', 'Ghi chép'], ['시간표', 'Thời khóa biểu']
]
const cardOf = (front, back) => ({ id: crypto.randomUUID(), front, back, known: false })

export function practiceStore(name, storage = () => localStorage) {
  const key = 'moabom.practice.v1:' + encodeURIComponent(name)
  function read() {
    try {
      const data = JSON.parse(storage().getItem(key) ?? '[]')
      if (!Array.isArray(data)) throw Error()
      return data
    } catch { throw Error('e_practiceStorage') }
  }
  function change(edit) {
    const data = edit(read())
    try { storage().setItem(key, JSON.stringify(data)) }
    catch { throw Error('e_practiceStorage') }
  }
  const update = (id, edit) => change(decks => {
    if (!decks.some(deck => deck.id === id)) throw Error('e_missing')
    return decks.map(deck => deck.id === id ? edit(deck) : deck)
  })
  return {
    read,
    create(title, sample = false) {
      title = title.trim()
      if (!title || title.length > 80) throw Error('e_practiceName')
      const id = crypto.randomUUID()
      change(decks => {
        if (decks.length >= 30) throw Error('e_full')
        return [...decks, { id, title, sample, cards: sample ? starter.map(([front, back]) => cardOf(front, back)) : [] }]
      })
      return id
    },
    save(deck, front, back, card) {
      front = front.trim()
      back = back.trim()
      if (!front || !back || front.length > 300 || back.length > 300) throw Error('e_practiceCard')
      update(deck, group => {
        if (card && !group.cards.some(entry => entry.id === card)) throw Error('e_missing')
        if (!card && group.cards.length >= 200) throw Error('e_full')
        const cards = card ? group.cards.map(entry => entry.id === card ? { ...entry, front, back, known: false } : entry)
          : [...group.cards, cardOf(front, back)]
        return { ...group, cards }
      })
    },
    mark(deck, card, known) {
      update(deck, group => ({ ...group, cards: group.cards.map(entry => entry.id === card ? { ...entry, known } : entry) }))
    },
    remove(deck, card) { update(deck, group => ({ ...group, cards: group.cards.filter(entry => entry.id !== card) })) },
    deleteDeck(deck) { change(decks => decks.filter(group => group.id !== deck)) }
  }
}

function shuffle(values, random) {
  const result = values.slice()
  for (let index = result.length - 1; index > 0; index--) {
    const pick = Math.floor(random() * (index + 1))
    ;[result[index], result[pick]] = [result[pick], result[index]]
  }
  return result
}

export function quizOptions(card, cards, random = Math.random) {
  const wrong = [...new Set(cards.map(entry => entry.back))].filter(back => back !== card.back)
  return wrong.length >= 2 ? shuffle([card.back, ...shuffle(wrong, random).slice(0, 2)], random) : []
}

export function practiceView(context, user) {
  const { el, t, action, ask, form, field, selectField, report, glyphs } = context
  const store = practiceStore(user)
  const root = el('div', { className: 'practice-view' })
  let active = '', mode = 'review', queue = [], index = 0, face = false, selection, options = [], score = 0
  const reset = () => { queue = []; index = 0; face = false; selection = undefined; options = []; score = 0 }
  const label = deck => deck.sample ? t('practiceSample') : deck.title

  function create(sample) {
    if (sample) {
      try { active = store.create(t('practiceSample'), true); reset(); render() } catch (error) { report(error) }
      return
    }
    form(t('practiceNewDeck'), [field(t('practiceDeckName'), el('input', { className: 'field', name: 'title', maxLength: 80 }))],
      t('save'), values => { active = store.create(values.get('title')); reset(); render() })
  }

  function edit(card) {
    form(t(card ? 'planEdit' : 'practiceAddCard'), ['front', 'back'].map(side => field(
      t(side === 'front' ? 'practiceFront' : 'practiceBack'),
      el('textarea', { className: 'field', name: side, maxLength: 300, value: card?.[side] ?? '' }))),
    t('save'), values => { store.save(active, values.get('front'), values.get('back'), card?.id); reset(); render() })
  }

  function start(deck, chosen) {
    reset()
    mode = chosen
    queue = (chosen === 'quiz' ? shuffle(deck.cards, Math.random) : deck.cards.filter(card => !card.known)).map(card => card.id)
    if (!queue.length) queue = deck.cards.map(card => card.id)
    render(true)
  }

  function chooseCard(card, known) {
    try {
      store.mark(active, card.id, known)
      if (known) score++
      index++
      face = false
      selection = undefined
      options = []
      render(true)
    } catch (error) { report(error) }
  }

  function exercise(deck) {
    if (!queue.length) return null
    if (index >= queue.length) return el('section', { className: 'practice-complete', role: 'status' },
      el('h2', {}, t('practiceFinished')), el('p', {}, t('practiceRemembered', score) + ' / ' + queue.length),
      action(t('practiceReview'), () => start(deck, 'review'), 'main'))
    const card = deck.cards.find(item => item.id === queue[index])
    if (!card) return null
    const question = el('div', { className: 'practice-round' }, el('p', { className: 'practice-position' },
      t('practicePosition', String(index + 1) + ' / ' + queue.length)))
    if (mode === 'review') {
      question.append(el('button', {
        className: 'practice-face', type: 'button', 'aria-pressed': String(face), 'data-practice-focus': '',
        onclick: () => { face = !face; render(true) }
      }, el('span', {}, t(face ? 'practiceBack' : 'practiceFront')),
      el('strong', { dir: 'auto' }, face ? card.back : card.front), el('small', {}, t('practiceFlip'))))
      if (face) question.append(el('div', { className: 'row' },
        action(t('practiceAgain'), () => chooseCard(card, false)), action(t('practiceKnown'), () => chooseCard(card, true), 'main')))
      return question
    }
    if (!options.length) options = quizOptions(card, deck.cards)
    question.append(el('div', { className: 'practice-question' }, el('span', {}, t('practiceFront')),
      el('h2', { dir: 'auto' }, card.front)),
    el('div', { className: 'practice-choices' }, options.map(answer => el('button', {
      type: 'button', className: 'btn practice-choice', disabled: selection !== undefined, dir: 'auto',
      'data-practice-focus': selection === undefined ? '' : undefined,
      'data-answer': selection === undefined ? undefined : answer === card.back ? 'right' : answer === selection ? 'wrong' : undefined,
      onclick: () => { selection = answer; render(true) }
    }, answer))))
    if (selection !== undefined) {
      question.append(el('p', { className: 'practice-feedback', role: 'status' },
        t(selection === card.back ? 'practiceCorrect' : 'practiceIncorrect', card.back)), el('button', {
        className: 'btn main', type: 'button', 'data-practice-focus': '', onclick: () => chooseCard(card, selection === card.back)
      }, t('practiceNext')))
    }
    return question
  }

  function render(focusCard = false) {
    try {
      const decks = store.read(), deck = decks.find(item => item.id === active) ?? decks[0]
      active = deck?.id ?? ''
      const add = action(t('practiceNewDeck'), () => create(false), 'main', glyphs.plus)
      const sample = decks.some(item => item.sample) ? null : action(t('practiceAddSample'), () => create(true))
      if (!deck) {
        root.replaceChildren(el('div', { className: 'practice-empty' }, el('p', {}, t('practiceEmpty')),
          el('div', { className: 'row' }, add, sample)))
        return
      }
      const size = deck.cards.length, count = deck.cards.filter(card => card.known).length
      const choices = new Set(deck.cards.map(card => card.back)).size >= 3
      const controls = el('div', { className: 'practice-toolbar' },
        selectField('deck', decks.map(d => [d.id, label(d)]), active, {
          'aria-label': t('practiceDeckName'), onchange: event => { active = event.target.value; reset(); render(); root.querySelector('select')?.focus() }
        }), add, sample)
      root.replaceChildren(controls, el('section', { className: 'practice-deck' },
        el('div', { className: 'section-bar' }, el('h2', { dir: 'auto' }, label(deck)),
          el('span', { className: 'practice-stats' }, t('practiceRemembered', count) + ' / ' + size)),
        el('div', { className: 'row' }, action(t('practiceAddCard'), () => edit()),
          size > 0 && action(t('practiceReview'), () => start(deck, 'review'), 'main'),
          choices && action(t('practiceQuiz'), () => start(deck, 'quiz'), 'main')),
        !choices && el('p', { className: 'practice-hint' }, t(size ? 'practiceQuizMinimum' : 'practiceNoCards'))),
      ...(queue.length ? [exercise(deck)].filter(Boolean) : []),
      el('details', { className: 'practice-manage' }, el('summary', {}, t('practiceManage')),
        el('ul', { className: 'plan-list' }, deck.cards.map(card => el('li', { className: 'plan-row' },
          el('div', { className: 'plan-task' }, el('strong', { dir: 'auto' }, card.front), el('p', { dir: 'auto' }, card.back)),
          el('div', { className: 'row' }, action(t('planEdit'), () => edit(card)),
            action(t('practiceRemoveCard'), () => ask(t('practiceRemoveCardAsk', card.front), t('practiceRemoveCard'), () => {
              store.remove(active, card.id); reset(); render()
            })))))),
        action(t('practiceDeleteDeck'), () => ask(t('practiceDeleteDeckAsk', label(deck)), t('practiceDeleteDeck'), () => {
          store.deleteDeck(active); reset(); render()
        }), 'bad')))
      if (focusCard) root.querySelector('[data-practice-focus]')?.focus()
    } catch (error) { root.replaceChildren(el('p', { className: 'error', role: 'alert' }, t(error.message))) }
  }

  render()
  return root
}
