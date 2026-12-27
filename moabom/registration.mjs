const schoolDate = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
})

function schoolAge(birthDate, now) {
  if (typeof birthDate !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null
  const parsed = new Date(birthDate)
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== birthDate) return null
  const date = Object.fromEntries(schoolDate.formatToParts(now).map(({ type, value }) => [type, value]))
  const today = date.year.padStart(4, '0') + '-' + date.month + '-' + date.day
  if (birthDate > today) return null
  return Number(date.year) - Number(birthDate.slice(0, 4)) - Number(today.slice(5) < birthDate.slice(5))
}

export function registrationFor(role, birthDate, now = new Date()) {
  const age = schoolAge(birthDate, now)
  if (age === null) return null
  if (role === 'gv' && age >= 18) return { role: 'gv', schoolLevel: null, under14: false }
  return { role: 'hs', schoolLevel: age < 11 ? 'primary' : age < 15 ? 'middle' : 'high', under14: age < 14 }
}
