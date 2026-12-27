// Các cặp chữ chỉ dùng cho dữ liệu mẫu. Bài mới và tài khoản thật dùng nội dung đã nhập.
const pairs = [
  ['Lớp 9B', '9학년 B반'],
  ['Lớp 10A1', '10학년 A1반'],
  ['Lớp 10A2', '10학년 A2반'],
  ['Dự án đọc sách', '독서 프로젝트'],
  ['Chia sẻ một cuốn sách và lý do em chọn nó.', '읽은 책 한 권과 그 책을 고른 이유를 소개해 보세요.'],
  ['Món ăn nhà em', '우리 집 음식'],
  ['Giới thiệu một món ăn và câu chuyện phía sau.', '우리 집 음식 한 가지와 거기에 얽힌 이야기를 소개해 보세요.'],
  ['Câu hỏi tuần này', '이번 주 질문'],
  ['Đăng câu hỏi em muốn cả lớp cùng giải đáp.', '반 친구들과 함께 풀고 싶은 질문을 올려 보세요.'],
  ['Góc sáng tạo', '창작 교실'],
  ['Đăng một ý tưởng, kể một câu chuyện hoặc chia sẻ bài làm em muốn các bạn đọc.', '아이디어나 이야기, 친구들에게 보여 주고 싶은 작품을 올려 보세요.'],
  ['Ý tưởng', '아이디어'],
  ['Câu chuyện', '이야기'],
  ['Bài làm', '작품'],
  ['Bữa sáng', '아침 식사'],
  ['Ngày Tết', '설날'],
  ['Món em tự nấu', '직접 만든 요리'],
  ['Một cuốn sổ cho những ý tưởng nhỏ', '작은 아이디어를 모으는 공책'],
  ['Mỗi bạn ghi lại một điều thú vị mình quan sát được trong tuần. Thứ Sáu, chúng ta chọn một ý tưởng để làm cùng nhau.', '이번 주에 발견한 재미있는 것 한 가지를 기록해 보세요. 금요일에 아이디어 하나를 골라 함께 해 봅시다.'],
  ['Mây Nhỏ', '작은 구름'],
  ['Mùi hương nhà em', '우리 집 냄새'],
  ['Mỗi sáng em thức dậy với mùi canh tương đậu. Bà bảo mùi ấy có thể theo thuyền đi xa lắm.', '매일 아침 된장국 냄새에 잠이 깹니다. 할머니는 그 냄새가 배를 타고 멀리까지 갈 수 있다고 하셨어요.'],
  ['Bồ Công Anh', '민들레'],
  ['Tấm áp phích cho vườn trường', '학교 텃밭 포스터'],
  ['Em vẽ một khu vườn nhỏ có rau thơm, có hoa và một chỗ để cả lớp ngồi đọc sách.', '허브와 꽃을 심고 반 친구들이 앉아 책을 읽을 수 있는 작은 정원을 그렸어요.'],
  ['Chim Sẻ', '참새'],
  ['Góc đọc sách trong lớp', '교실 속 독서 공간'],
  ['Em muốn mỗi tuần có một bạn chọn truyện hay để chia sẻ cùng lớp. Mình có thể bắt đầu từ những cuốn đang có.', '매주 한 명씩 재미있는 이야기를 골라 반 친구들과 나누고 싶어요. 교실에 있는 책부터 시작해도 좋겠어요.'],
  ['Hạt Mưa', '빗방울'],
  ['Con mèo đợi trăng', '달을 기다리는 고양이'],
  ['Mỗi tối, con mèo mướp lại trèo lên mái ngói và đợi trăng. Nó tin rằng trăng là một chiếc bát sữa.', '고양이는 매일 밤 지붕에 올라가 달을 기다려요. 달이 우유 한 그릇이라고 믿거든요.'],
  ['Sao Nhỏ', '작은 별'],
  ['Cây lớn lên thế nào?', '식물은 어떻게 자랄까요?'],
  ['Em vẽ lại các giai đoạn từ khi hạt nảy mầm đến khi có hai chiếc lá đầu tiên.', '씨앗이 싹을 틔우고 첫 잎 두 장이 나올 때까지의 과정을 그렸어요.'],
  ['Lá Xanh', '초록 잎'],
  ['Ý tưởng cho giờ sinh hoạt', '학급 활동 아이디어'],
  ['Em muốn thử một hoạt động kể chuyện bằng ba bức ảnh.', '사진 세 장으로 이야기를 만드는 활동을 해 보고 싶어요.'],
  ['Học Trò', '학생'],
  ['Mình sẽ thử ghi lại ý tưởng sau giờ học!', '수업이 끝나면 아이디어를 적어 볼게요!'],
  ['Giáo viên mẫu', '체험 교사'],
  ['Học sinh mẫu', '체험 학생'],
  ['Thảo luận ý tưởng', '아이디어 토론'],
  ['Giờ đọc sách', '독서 시간'],
  ['Phòng 101', '101호'],
  ['Thư viện', '도서관'],
  ['Mang sách cho buổi đọc chung', '함께 읽을 책을 가져오세요'],
  ['Thứ Hai, mỗi bạn mang một cuốn sách yêu thích để giới thiệu với lớp.', '월요일에 좋아하는 책 한 권을 가져와 반 친구들에게 소개해 주세요.']
]

const toKorean = new Map(pairs)
const toVietnamese = new Map(pairs.map(([vi, ko]) => [ko, vi]))
const fields = new Set(['title', 'body', 'name', 'about', 'displayName', 'className', 'boardTitle', 'pen', 'inviter', 'room'])
const inviters = new Map([['giaovien-mau', 'Giáo viên mẫu'], ['hocsinh-mau', 'Học sinh mẫu']])

export function localizeDemo(payload, locale) {
  if (locale !== 'ko' && locale !== 'vi') return payload
  const dictionary = locale === 'ko' ? toKorean : toVietnamese
  const lookup = value => dictionary.get(value) ?? value
  function translate(value) {
    if (Array.isArray(value)) return value.map(translate)
    if (!value || typeof value !== 'object') return value
    const localized = Object.fromEntries(Object.entries(value).map(([key, field]) => {
      if (key === 'columns' && Array.isArray(field)) return [key, field.map(lookup)]
      if (key === 'inviter' && inviters.has(field)) return [key, lookup(inviters.get(field))]
      if (fields.has(key) && typeof field === 'string') return [key, lookup(field)]
      return [key, translate(field)]
    }))
    if (value.lang && localized.title !== value.title && localized.body !== value.body) localized.lang = locale
    return localized
  }
  return translate(payload)
}
