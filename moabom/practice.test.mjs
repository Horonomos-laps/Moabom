import assert from 'node:assert/strict'
import { test } from 'node:test'
import { practiceStore, quizOptions } from './public/practice.js'

test('bộ thẻ lưu riêng theo tài khoản và nhớ kết quả luyện qua lần mở lại', () => {
  const values = new Map()
  const storage = () => ({ getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) })
  const store = practiceStore('an', storage)
  const deck = store.create('Từ mới')
  store.save(deck, ' 수업 ', 'Tiết học')
  const [card] = store.read()[0].cards
  assert.equal(card.front, '수업')
  store.mark(deck, card.id, true)
  assert.equal(practiceStore('an', storage).read()[0].cards[0].known, true)
  assert.deepEqual(practiceStore('binh', storage).read(), [])
  store.save(deck, '수업', 'Buổi học', card.id)
  assert.equal(store.read()[0].cards[0].known, false)
  store.remove(deck, card.id)
  assert.equal(store.read()[0].cards.length, 0)
  store.deleteDeck(deck)
  assert.deepEqual(store.read(), [])
})

test('trắc nghiệm có một đáp án đúng và hai đáp án khác nhau', () => {
  const answers = ['Tiết học', 'Từ vựng', 'Ôn tập', 'Từ vựng', 'Thư viện'].map(back => ({ back }))
  const options = quizOptions(answers[0], answers, () => 0.25)
  assert.equal(options.length, 3)
  assert.equal(new Set(options).size, 3)
  assert.equal(options.filter(answer => answer === 'Tiết học').length, 1)
  assert.deepEqual(quizOptions(answers[0], answers.slice(0, 2)), [])
})
