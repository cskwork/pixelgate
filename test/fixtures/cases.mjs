/**
 * 정답이 정해진 검수 화면 모음입니다.
 *   clean  결함이 없는 화면. 결함을 하나라도 올리면 오탐입니다.
 *   defect 결함이 있는 화면. expect에 적은 결함을 정확히 찾아야 하고, 그 밖의 결함은 오탐입니다.
 *   hold   근거가 부족한 화면. 결함으로 올려도, 통과로 처리해도 틀립니다.
 */
const rgb = (hex) => ({ r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255 });
const fill = (hex, extra) => [{ type: 'SOLID', color: rgb(hex), ...extra }];
const box = (x, y, width, height) => ({ absoluteBoundingBox: { x, y, width, height } });

const frame = (children, width = 1280) => ({ id: '1:1', type: 'FRAME', name: '화면', ...box(0, 0, width, 800), children });
const text = (characters, { size = 24, weight = 700, color = '#1D1D1F', at = [0, 0], ...extra } = {}) => ({
  id: `t:${characters}:${at}`, type: 'TEXT', name: characters, characters, fills: fill(color),
  style: { fontSize: size, fontWeight: weight }, ...box(at[0], at[1], 200, 30), ...extra
});
const button = (label, extra = {}) => ({
  id: `b:${label}`, type: 'INSTANCE', name: '주문 버튼', cornerRadius: 24, fills: fill('#0066CC'), ...box(0, 0, 160, 48),
  children: [text(label, { size: 16, weight: 600, color: '#FFFFFF' })], ...extra
});

const BTN = 'height:48px;width:160px;border:0;border-radius:24px;background:#0066cc;color:#fff;font-size:16px;font-weight:600;word-break:keep-all;';
const H1 = 'margin:0;font-size:24px;font-weight:700;color:#1d1d1f;word-break:keep-all;';
const TITLE = '주문을 확인해 주세요';
const MAIL = '이메일을 입력해 주세요';
const FIELD_TEXT = { size: 16, weight: 400, color: '#6E6E73' };
const FIELD_CSS = '<style>input,select{font-size:16px;font-weight:400;color:#6e6e73;height:48px}input::placeholder{color:#6e6e73}</style>';
const SAVE_STEP = '[클릭] 저장 -> 완료했습니다';
const SAVE = '<button onclick="s.textContent=\'완료했습니다\'">저장</button><p id="s"></p>';
const WORD = (characters) => frame([text(characters, { size: 16, weight: 400 })]);
const WORD_CSS = '<style>body,button,label{font-size:16px;font-weight:400;color:#1d1d1f;word-break:keep-all}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}</style>';
const LAYER = 'position:absolute;inset:0;';
const BANNER = (color) => frame([text('배너', { color })]);
const OPEN_THEN_SAVE = (open) => `<h1 style="${H1}">${TITLE}</h1>${open}<button onclick="if(!window.opened)s.textContent='저장했습니다'">저장</button><p id="s"></p>`;
const PLAIN = '<style>body{margin:0;color:#1d1d1f}a{color:inherit;font-size:14px}h1,h2{margin:0;font-weight:700}</style>';
const ORDERS = `${PLAIN}<nav style="padding:20px 40px"><a href="#">주문 내역</a></nav><main style="padding:40px"><h1 style="font-size:32px">주문 내역</h1></main>`;
const ORDERS_H1 = (at, extra) => text('주문 내역', { size: 32, at, ...extra });
/** 시안과 똑같이 만들었지만 전체가 shift px만큼 아래에 놓인 화면들. 엉뚱한 요소가 시안의 자리에 정확히 놓이는 거리를 포함합니다. */
const lower = (shift, html) => `${PLAIN}<div style="height:${shift}px"></div>${html}`;
const ORDERS_BOTH = frame([text('주문 내역', { size: 14, weight: 400, ...box(40, 20, 60, 20) }), ORDERS_H1([40, 100], box(40, 100, 140, 40))]);
const CRUMB_DESIGN = frame([text('주문 내역', { size: 12, weight: 400, color: '#6E6E73', ...box(40, 80, 52, 16) }), text('주문 내역', { size: 28, ...box(40, 104, 130, 36) })]);
const CRUMB = (shift, h1 = 'font-size:28px') => lower(shift, `<main style="padding:80px 40px"><a href="#" style="display:block;font-size:12px;line-height:16px;color:#6e6e73">주문 내역</a><h1 style="margin-top:8px;line-height:36px;${h1}">주문 내역</h1></main>`);
const REVIEW_DESIGN = frame([text('리뷰', { size: 16, weight: 400, ...box(40, 400, 40, 20) }), text('리뷰', { size: 24, ...box(40, 460, 60, 30) })]);
const REVIEW_TAB = (shift) => lower(400 + shift, '<div style="padding:0 40px"><button style="border:0;padding:0;background:none;height:20px;display:block;font-size:16px;color:inherit">리뷰</button><h2 style="margin-top:40px;font-size:24px;line-height:30px">리뷰</h2></div>');
/** 버튼 프레임만 비교하도록 안쪽 글자 레이어는 크기를 적지 않습니다. */
const JOIN = (y, extra) => button('가입', { id: `join${y}`, ...box(0, y, 160, 48), children: [{ id: `label${y}`, type: 'TEXT', name: '가입', characters: '가입', ...box(60, y + 14, 40, 20) }], ...extra });
const JOIN_AT = (y, css = '') => `<button style="${BTN}position:absolute;left:0;top:${y}px;${css}">가입</button>`;
const DIM = `<style>.dim::before{content:'';${LAYER}background:#000}</style>`;
const MANY = Array.from({ length: 126 }, (_, i) => text(`항목${i + 1}`));

export const CASES = [
  // --- 오탐이 나기 쉬운 정상 화면 ---
  { kind: 'clean', name: '제목을 감싼 div가 있어도 제목 요소를 잰다', design: frame([text(TITLE)]), html: `<div style="font-size:16px"><div><h1 style="${H1}">${TITLE}</h1></div></div>` },
  { kind: 'clean', name: '시안의 줄바꿈이 <br>로 구현됐다', design: frame([text('주문을\n확인해 주세요')]), html: `<h1 style="${H1}">주문을<br>확인해 주세요</h1>` },
  { kind: 'clean', name: '시안 버튼 프레임과 button 요소를 짝짓는다', design: frame([button('주문하기')]), html: `<button style="${BTN}"><span>주문하기</span></button>` },
  { kind: 'clean', name: '알약형 버튼을 9999px로 구현했다', design: frame([button('주문하기', { cornerRadius: 100 })]), html: `<button style="${BTN}border-radius:9999px">주문하기</button>` },
  { kind: 'clean', name: '둥글기를 50%로 구현했다', design: frame([button('주문', { ...box(0, 0, 48, 48) })]), html: `<button style="${BTN}width:48px;border-radius:50%">주문</button>` },
  { kind: 'clean', name: '색을 oklch로 적었다', design: frame([text(TITLE, { color: '#000000' })]), html: `<h1 style="${H1}color:oklch(0 0 0)">${TITLE}</h1>` },
  { kind: 'clean', name: '버튼 배경이 부모에서 비쳐 보인다', design: frame([button('더 보기', { fills: fill('#FFFFFF'), children: [text('더 보기', { size: 16, weight: 600 })] })]), html: `<div style="background:#fff"><button style="${BTN}background:transparent;color:#1d1d1f">더 보기</button></div>` },
  { kind: 'clean', name: 'gap 대신 margin으로 간격을 만들었다', design: frame([button('주문', { itemSpacing: 12, children: [text('주문', { size: 16, weight: 600, color: '#FFFFFF' }), { id: 'i', type: 'VECTOR' }] })]), html: `<button style="${BTN}display:flex;align-items:center"><span style="margin-right:12px">주문</span><i style="width:16px;height:16px;background:#fff"></i></button>` },
  { kind: 'clean', name: '1px와 한 단계 굵기 차이', design: frame([text(TITLE)]), html: `<h1 style="${H1}font-size:23px;font-weight:800">${TITLE}</h1>` },
  { kind: 'clean', name: '등장 애니메이션이 끝난 값으로 잰다', design: frame([text(TITLE)]), html: `<style>@keyframes i{from{opacity:.2;transform:scale(.5)}}h1{animation:i 60s both}</style><h1 style="${H1}">${TITLE}</h1>` },
  { kind: 'clean', name: '한 줄에 들어가는 한글은 word-break를 묻지 않는다', design: frame([text(TITLE)]), html: `<h1 style="${H1}word-break:normal">${TITLE}</h1>` },
  { kind: 'clean', name: '같은 문구가 두 번 나오면 시안 위치로 고른다', design: frame([text('주문', { size: 32, at: [600, 500] })]), html: `<p style="font-size:14px;margin:0">주문</p><h1 style="${H1}font-size:32px;position:absolute;left:600px;top:500px">주문</h1>` },
  { kind: 'clean', name: '메뉴 링크와 화면 너비를 채운 제목의 문구가 같다', design: frame([text('주문 내역', { size: 14, weight: 400, ...box(40, 20, 60, 20) }), ORDERS_H1([40, 100], box(40, 100, 140, 40))]), html: ORDERS },
  { kind: 'clean', name: '제목과 같은 문구의 메뉴 링크가 시안에는 없다', design: frame([ORDERS_H1([40, 100], box(40, 100, 140, 40))]), html: ORDERS },
  { kind: 'clean', name: '시안의 제목 글상자가 화면 너비를 채운다', design: frame([ORDERS_H1([40, 100], box(40, 100, 1200, 40))]), html: ORDERS },
  { kind: 'clean', name: '제목과 아래 버튼의 문구가 같다', design: frame([text('회원가입', { size: 32, ...box(40, 40, 130, 40) }), button('회원가입', { ...box(40, 300, 160, 48), children: [text('회원가입', { size: 16, weight: 600, color: '#FFFFFF', ...box(90, 314, 60, 20) })] })]), html: `${PLAIN}<main style="padding:40px"><h1 style="font-size:32px">회원가입</h1><div style="height:216px"></div><button style="${BTN}">회원가입</button></main>` },
  { kind: 'clean', name: '가운데 정렬한 영역의 제목과 버튼의 문구가 같다', design: frame([text('이용약관', { ...box(40, 40, 100, 30) })]), html: `${PLAIN}<div style="max-width:1200px;margin:0 auto;padding-top:40px"><h2 style="font-size:24px">이용약관</h2><p>안내 본문</p><button>이용약관</button></div>` },
  { kind: 'clean', name: '모습이 같은 버튼이 시안보다 아래에 놓였다', design: frame([0, 100, 200].map((y) => text('담기', { size: 16, weight: 600, color: '#FFFFFF', ...box(60, y + 14, 30, 20) }))), html: `${PLAIN}${[60, 160, 260].map((y) => `<button style="${BTN}position:absolute;left:0;top:${y}px">담기</button>`).join('')}` },
  { kind: 'clean', name: '본문 속 링크는 터치 크기 예외다', design: frame([text(TITLE)]), viewports: [375], html: `<h1 style="${H1}">${TITLE}</h1><p>자세한 내용은 <a href="#a">안내</a>를 보세요.</p>` },
  { kind: 'clean', name: '체크박스는 라벨까지 누를 수 있다', design: frame([text(TITLE)]), viewports: [375], html: `<h1 style="${H1}">${TITLE}</h1><label style="display:flex;align-items:center;height:48px"><input type="checkbox">동의</label>` },
  { kind: 'clean', name: '가로 스크롤 목록은 화면 넘침이 아니다', design: frame([text(TITLE)]), viewports: [375], html: `<h1 style="${H1}">${TITLE}</h1><div style="overflow-x:auto"><div style="width:900px;height:60px">목록</div></div>` },
  { kind: 'clean', name: '넘침을 잘라낸 화면은 가로로 움직이지 않는다', design: frame([text(TITLE)]), viewports: [375], html: `<style>body{overflow-x:hidden}</style><h1 style="${H1}">${TITLE}</h1><div style="width:900px;height:20px"></div>` },
  { kind: 'clean', name: '모바일 시안은 모바일 너비에서 잰다', design: frame([text(TITLE, { size: 20 })], 390), viewports: [375], html: `<style>h1{font-size:32px}@media(max-width:600px){h1{font-size:20px}}</style><h1 style="${H1.replace('font-size:24px;', '')}">${TITLE}</h1>` },
  { kind: 'clean', name: '안내를 alert로 띄운다', design: frame([text(TITLE)]), requirements: '[클릭] 저장 -> 저장했습니다', html: `<h1 style="${H1}">${TITLE}</h1><button onclick="alert('저장했습니다')">저장</button>` },
  { kind: 'clean', name: '본문에 버튼과 같은 말이 먼저 나온다', design: frame([text(TITLE)]), requirements: '[클릭] 저장 -> 완료했습니다', html: `<h1 style="${H1}">${TITLE}</h1><p>저장 버튼을 누르세요</p><button onclick="o.textContent='완료했습니다'">저장</button><p id="o"></p>` },
  { kind: 'clean', name: '피그마 댓글의 대화는 요구사항이 아니다', design: frame([text(TITLE)]), comments: ['여기 색을 조금만 더 진하게 하면 어떨까요?', '확인했습니다'], html: `<h1 style="${H1}">${TITLE}</h1>` },
  { kind: 'clean', name: '반투명 버튼의 흰 글자는 흰 바탕에서 흰색 그대로다', design: frame([text('주문', { size: 16, weight: 600, color: '#FFFFFF' })]), html: `<button style="${BTN}background:#000;opacity:.5">주문</button>` },
  { kind: 'clean', name: '시안과 구현이 같은 묶음 투명도를 쓴다', design: frame([{ id: 'g', type: 'GROUP', name: '묶음', opacity: 0.4, children: [button('주문하기')] }]), html: `<div style="opacity:.4"><button style="${BTN}">주문하기</button></div>` },
  { kind: 'clean', name: '시안 문구를 placeholder로 구현했다', design: frame([text(MAIL, FIELD_TEXT)]), html: `${FIELD_CSS}<input placeholder="${MAIL}">` },
  { kind: 'clean', name: '시안 문구가 입력값으로 채워져 있다', design: frame([text('김가람', FIELD_TEXT)]), html: `${FIELD_CSS}<input value="김가람">` },
  { kind: 'clean', name: '시안 문구가 고른 선택지에 보인다', design: frame([text('서울', FIELD_TEXT)]), html: `${FIELD_CSS}<select><option>부산</option><option selected>서울</option></select>` },
  { kind: 'clean', name: '요구사항의 문구가 placeholder로 보인다', design: frame([text(TITLE)]), requirements: `[요소] ${MAIL}`, html: `<h1 style="${H1}">${TITLE}</h1><input placeholder="${MAIL}">` },
  { kind: 'clean', name: '앞 단계가 다른 화면으로 이동했다', design: frame([text(TITLE)]), requirements: `[클릭] 도움말 -> 도움말 본문\n${SAVE_STEP}`, pages: { '/help': '<p>도움말 본문</p>' }, html: `<h1 style="${H1}">${TITLE}</h1><a href="/help">도움말</a>${SAVE}` },
  { kind: 'clean', name: '앞 단계로 이동한 화면에도 같은 이름의 버튼이 있다', design: frame([text(TITLE)]), requirements: `[클릭] 도움말 -> 도움말 본문\n${SAVE_STEP}`, pages: { '/help': '<p>도움말 본문</p><button>저장</button>' }, html: `<h1 style="${H1}">${TITLE}</h1><a href="/help">도움말</a>${SAVE}` },
  { kind: 'clean', name: '앞 단계가 연 창이 다음 버튼과 입력란을 가린다', design: frame([text(TITLE)]), requirements: `[클릭] 안내 -> 읽어 주세요\n${SAVE_STEP}\n[클릭] 안내 -> 읽어 주세요\n[입력] 이름=가람 후 저장 -> 완료했습니다`, html: `<h1 style="${H1}">${TITLE}</h1><button onclick="d.showModal()">안내</button><label>이름 <input></label>${SAVE}<dialog id="d">읽어 주세요 <button onclick="d.close()">확인</button></dialog>` },
  { kind: 'clean', name: '문구가 둘인 버튼을 버튼 전체와 짝짓는다', design: frame([button('구매', { children: [text('구매', { size: 16, weight: 600, color: '#FFFFFF' }), text('12,000원', { size: 16, weight: 600, color: '#FFFFFF' })] })]), html: `<button style="${BTN}"><span>구매</span> <span>12,000원</span></button>` },
  { kind: 'clean', name: '버튼 문구 옆에 가격이 붙어 있다', design: WORD('구매'), html: `${WORD_CSS}<button>구매 <span>12,000원</span></button>` },
  { kind: 'clean', name: '링크 문구 옆에 개수가 붙어 있다', design: WORD('장바구니'), html: `${WORD_CSS}<a>장바구니<span>3</span></a>` },
  { kind: 'clean', name: '문장 끝에 링크가 붙어 있다', design: WORD('계정이 없으신가요?'), html: `${WORD_CSS}<p>계정이 없으신가요? <a>회원가입</a></p>` },
  { kind: 'clean', name: '화면 낭독기용 문구가 버튼에 함께 있다', design: WORD('공유'), html: `${WORD_CSS}<button>공유<span class="sr" style="color:red;font-size:9px">공유</span></button>` },
  { kind: 'clean', name: '라벨에 필수 표시가 붙어 있다', design: WORD('이메일'), html: `${WORD_CSS}<label>이메일<span>*</span></label>` },
  { kind: 'clean', name: '라벨이 선택 상자를 감싼다', design: WORD('지역'), html: `${WORD_CSS}<label>지역 <select><option>서울</option></select></label>` },
  { kind: 'clean', name: '라벨이 여러 줄 입력란을 감싼다', design: WORD('메모'), html: `${WORD_CSS}<label>메모<textarea>기본값</textarea></label>` },
  { kind: 'clean', name: '화면 낭독기용 문구가 있어도 버튼 프레임과 짝짓는다', design: frame([button('저장')]), html: `${WORD_CSS}<button style="${BTN}">저장<span class="sr">새 창</span></button>` },
  { kind: 'clean', name: 'placeholder에 opacity를 썼다', design: frame([text(MAIL, { ...FIELD_TEXT, color: '#808080' })]), html: `${FIELD_CSS}<style>input::placeholder{color:#000;opacity:.5}</style><input placeholder="${MAIL}">` },
  { kind: 'clean', name: '불투명한 카드 뒤에 있는 배경은 글자색에 영향이 없다', design: BANNER('#808080'), html: `<div style="position:relative"><div style="${LAYER}background:#000"></div><div style="position:relative;background:#fff"><p style="${H1}color:rgba(0,0,0,.5)">배너</p></div></div>` },
  { kind: 'clean', name: '형제 요소의 ::before가 글자에서 떨어진 곳에 있다', design: BANNER('#808080'), html: `${DIM}<div style="position:relative;height:80px"><div class="dim"></div></div><p style="${H1}color:rgba(0,0,0,.5)">배너</p>` },
  { kind: 'clean', name: '투명한 버튼 모서리에 작은 배지가 겹친다', design: frame([button('더 보기', { fills: fill('#FFFFFF'), children: [text('더 보기', { size: 16, weight: 600 })] })]), html: `<div style="position:relative;width:160px"><button style="${BTN}background:none;color:#1d1d1f">더 보기</button><i style="position:absolute;right:0;top:0;width:16px;height:16px;background:red"></i></div>` },
  ...[16, 24, 28, 32, 40, 48, 200].map((shift) => ({ kind: 'clean', name: `작은 안내 글과 제목의 문구가 같고 화면이 ${shift}px 아래에 있다`, design: CRUMB_DESIGN, html: CRUMB(shift) })),
  ...[60, 70, 80, 100, 150, 400].map((shift) => ({ kind: 'clean', name: `메뉴 링크와 제목의 문구가 같고 화면이 ${shift}px 아래에 있다`, design: ORDERS_BOTH, html: lower(shift, ORDERS) })),
  ...[60, 80, 100].map((shift) => ({ kind: 'clean', name: `탭 버튼과 제목의 문구가 같고 화면이 ${shift}px 아래에 있다`, design: REVIEW_DESIGN, html: REVIEW_TAB(shift) })),
  { kind: 'clean', name: '문구가 같고 높이가 다른 두 버튼이 100px 아래에 있다', design: frame([JOIN(0, { ...box(0, 0, 160, 36), cornerRadius: 18 }), JOIN(100)]), html: `${PLAIN}${JOIN_AT(100, 'height:36px')}${JOIN_AT(200)}` },
  { kind: 'clean', name: '시안의 대문자를 text-transform으로 구현했다', design: WORD('SIGN IN'), html: `${WORD_CSS}<button style="text-transform:uppercase">Sign in</button>` },
  { kind: 'clean', name: 'scale: 0으로 감춘 ::before는 배경이 아니다', design: BANNER('#808080'), html: `<style>div{position:relative}div::before{content:'';${LAYER}scale:0;background:#000}</style><div><p style="${H1}position:relative;color:rgba(0,0,0,.5)">배너</p></div>` },

  // --- 반드시 찾아야 하는 결함 ---
  { kind: 'defect', name: '글자 크기가 4px 크다', expect: ['fontSize'], design: frame([text(TITLE)]), html: `<h1 style="${H1}font-size:28px">${TITLE}</h1>` },
  { kind: 'defect', name: '버튼 색과 높이가 다르다', expect: ['backgroundColor', 'height'], design: frame([button('주문하기', { cornerRadius: 4 })]), html: `<button style="${BTN}border-radius:4px;background:#6d28d9;height:34px">주문하기</button>` },
  { kind: 'defect', name: '반투명 때문에 글자색이 옅어졌다', expect: ['color'], design: frame([text(TITLE)]), html: `<h1 style="${H1}opacity:.4">${TITLE}</h1>` },
  { kind: 'defect', name: '시안 문구가 화면에 없다', expect: ['presence'], design: frame([text(TITLE)]), html: '<h1>다른 제목</h1>' },
  { kind: 'defect', name: '375px에서 가로로 넘친다', expect: ['overflow-x'], design: frame([text(TITLE)]), viewports: [375, 1280], html: `<h1 style="${H1}">${TITLE}</h1><div id="wide" style="width:420px;height:20px"></div>` },
  { kind: 'defect', name: '한글 단어 중간에서 줄이 바뀐다', expect: ['wordBreak'], design: frame([text(TITLE)]), html: `<h1 style="${H1}">${TITLE}</h1><p style="width:50px;font-size:16px;word-break:break-all">세라믹핸드드립 주전자</p>` },
  { kind: 'defect', name: '터치 영역이 18px뿐이다', expect: ['minHeight'], design: frame([text(TITLE)]), viewports: [375], html: `<h1 style="${H1}">${TITLE}</h1><button style="height:18px;padding:0;border:0">닫기</button>` },
  { kind: 'defect', name: '눌러도 아무 일이 없다', expect: ['click_expect'], design: frame([text(TITLE)]), requirements: '[클릭] 저장 -> 저장했습니다', html: `<h1 style="${H1}">${TITLE}</h1><button>저장</button>` },
  { kind: 'defect', name: '빈 값 제출에 안내가 없다', expect: ['input_submit'], design: frame([text(TITLE)]), requirements: '[입력] 이름= 후 저장 -> 이름을 입력해 주세요', html: `<h1 style="${H1}">${TITLE}</h1><label>이름 <input></label><button>저장</button>` },
  { kind: 'defect', name: '불투명한 버튼이 반투명한 부모 때문에 옅어졌다', expect: ['backgroundColor'], design: frame([button('주문하기')]), html: `<div style="opacity:.4"><button style="${BTN}">주문하기</button></div>` },
  { kind: 'defect', name: 'placeholder 색이 시안과 다르다', expect: ['color'], design: frame([text(MAIL, FIELD_TEXT)]), html: `${FIELD_CSS}<style>input::placeholder{color:#d00}</style><input placeholder="${MAIL}">` },
  { kind: 'defect', name: '앞 단계와 관계없이 눌러도 아무 일이 없다', expect: ['click_expect'], design: frame([text(TITLE)]), requirements: '[클릭] 안내 -> 읽어 주세요\n[클릭] 저장 -> 완료했습니다', html: `<h1 style="${H1}">${TITLE}</h1><button onclick="o.textContent='읽어 주세요'">안내</button><button>저장</button><p id="o"></p>` },
  { kind: 'defect', name: 'placeholder의 opacity 때문에 글자가 옅다', expect: ['color'], design: frame([text(MAIL, { ...FIELD_TEXT, color: '#1D1D1F' })]), html: `${FIELD_CSS}<style>input::placeholder{color:#1d1d1f;opacity:.3}</style><input placeholder="${MAIL}">` },
  { kind: 'defect', name: '시안 너비에서는 높고 모바일에서는 18px이다', expect: ['height', 'minHeight'], design: frame([button('주문하기')]), viewports: [375, 1280], html: `<style>button{height:60px}@media(max-width:600px){button{height:18px}}</style><button style="${BTN.replace('height:48px;', '')}padding:0;border-radius:24px">주문하기</button>` },
  { kind: 'defect', name: '문구 옆에 다른 문구가 있어도 색이 다르면 찾는다', expect: ['color'], design: WORD('구매'), html: `${WORD_CSS}<button style="color:#d00">구매 <span>12,000원</span></button>` },
  { kind: 'defect', name: '메뉴 링크와 문구가 같은 제목의 크기가 다르다', expect: ['fontSize'], design: frame([ORDERS_H1([40, 100], box(40, 100, 140, 40))]), html: ORDERS.replace('font-size:32px', 'font-size:40px') },
  { kind: 'defect', name: '화면이 24px 아래에 있어도 제목의 크기가 다르면 찾는다', expect: ['fontSize'], design: CRUMB_DESIGN, html: CRUMB(24, 'font-size:34px') },
  { kind: 'defect', name: '문구와 기준이 같은 세 버튼 가운데 하나만 색이 다르다', expect: ['backgroundColor'], design: frame([JOIN(0), JOIN(100), JOIN(200)]), html: `${PLAIN}${JOIN_AT(60)}${JOIN_AT(160, 'background:#d00')}${JOIN_AT(260)}` },

  // --- 판정을 보류해야 하는 화면 ---
  { kind: 'hold', name: '기대 문구가 누르기 전부터 보인다', design: frame([text(TITLE)]), requirements: '[클릭] 담기 -> 담았습니다', html: `<h1 style="${H1}">${TITLE}</h1><button>담기</button><p>담았습니다</p>` },
  { kind: 'hold', name: '비교할 시안 항목이 하나도 없다', design: frame([]), html: '<p>내용</p>' },
  { kind: 'hold', name: '그라데이션 배경은 한 가지 색이 아니다', design: frame([button('주문하기')]), html: `<button style="${BTN}background:linear-gradient(#06c,#039)">주문하기</button>` },
  { kind: 'hold', name: '글자가 없는 카드 프레임은 짝을 지을 수 없다', design: frame([{ id: 'c', type: 'FRAME', name: '배너 카드', cornerRadius: 12, ...box(0, 0, 300, 100) }]), html: '<div style="border-radius:12px;height:100px"></div>' },
  { kind: 'hold', name: '메뉴 안에 숨어 있는 문구', design: frame([text('로그아웃')]), html: '<nav style="display:none">로그아웃</nav><p>본문</p>' },
  { kind: 'hold', name: '자유롭게 쓴 문장은 실행하지 않는다', design: frame([text(TITLE)]), requirements: '전체적으로 더 빠르게 느껴졌으면 좋겠음', html: `<h1 style="${H1}">${TITLE}</h1>` },
  { kind: 'hold', name: '시안 항목이 많아 일부를 비교하지 못했다', design: frame(MANY), html: MANY.slice(0, -1).map((t) => `<p style="${H1}">${t.characters}</p>`).join('') },
  { kind: 'hold', name: '헤더 프레임을 그 안의 로고 링크와 비교하지 않는다', design: frame([button('로고', { name: 'Header', ...box(0, 0, 1280, 64), children: [text('로고', { size: 16, weight: 400 })] })]), html: '<header style="height:64px;font-size:16px"><a href="#" style="color:#1d1d1f">로고</a></header>' },
  { kind: 'hold', name: '버튼 묶음을 그 안의 첫 버튼과 비교하지 않는다', design: frame([button('취소', { name: '버튼 묶음', ...box(0, 0, 340, 80), children: [text('취소', { size: 16, weight: 600, color: '#FFFFFF' }), text('확인', { size: 16, weight: 600, color: '#FFFFFF' })] })]), html: `<div style="height:80px"><button style="${BTN}">취소</button> <button style="${BTN}">확인</button></div>` },
  { kind: 'hold', name: '입력값이 placeholder를 가리고 있다', design: frame([text(MAIL, FIELD_TEXT)]), html: `${FIELD_CSS}<input placeholder="${MAIL}" value="a@b.c">` },
  { kind: 'hold', name: '고르지 않은 선택지에만 있는 문구', design: frame([text('부산', FIELD_TEXT)]), html: `${FIELD_CSS}<select><option>부산</option><option selected>서울</option></select>` },
  { kind: 'hold', name: '문구가 문장의 일부로만 있다', design: WORD('가격 10원'), html: `${WORD_CSS}<p>가격 <b>10</b>원입니다</p>` },
  { kind: 'hold', name: '누를 수 있는 카드 안의 버튼 모양 글자', design: frame([button('자세히 보기')]), html: `<a href="#a" style="display:block;height:300px"><h3>상품</h3><span style="${BTN}display:inline-block;line-height:48px">자세히 보기</span></a>` },
  { kind: 'hold', name: '글자가 하나뿐인 카드 링크 안의 버튼 모양 글자', design: frame([button('자세히 보기')]), html: `<a href="#a" style="display:block;height:300px"><span style="${BTN}display:inline-block;line-height:48px">자세히 보기</span></a>` },
  { kind: 'hold', name: '버튼에 시안에 없는 문구가 더 있다', design: frame([button('구매')]), html: `<button style="${BTN}">구매 <span>12,000원</span></button>` },
  { kind: 'hold', name: '반투명한 글자 뒤에 형제 요소가 배경을 그린다', design: BANNER('#808080'), html: `<div style="position:relative"><div style="${LAYER}background:#000"></div><p style="${H1}position:relative;color:rgba(255,255,255,.5)">배너</p></div>` },
  { kind: 'hold', name: '첫 화면 아래의 반투명한 글자 뒤에도 배경이 있다', design: BANNER('#808080'), html: `<div style="height:3000px"></div><div style="position:relative"><div style="${LAYER}background:#000;pointer-events:none"></div><p style="${H1}position:relative;color:rgba(255,255,255,.5)">배너</p></div>` },
  { kind: 'hold', name: '반투명한 글자 뒤의 배경을 ::before가 그린다', design: BANNER('#808080'), html: `<style>div{position:relative}div::before{content:'';${LAYER}background:#000}</style><div><p style="${H1}position:relative;color:rgba(255,255,255,.5)">배너</p></div>` },
  { kind: 'hold', name: '반투명한 글자 뒤의 배경을 형제 요소의 ::before가 그린다', design: BANNER('#808080'), html: `${DIM}<section style="position:relative;height:200px"><div class="dim" style="${LAYER}"></div><p style="${H1}position:relative;color:rgba(255,255,255,.5)">배너</p></section>` },
  { kind: 'hold', name: '높이가 0인 형제 요소의 ::before가 배경을 그린다', design: BANNER('#808080'), html: `${DIM}<section style="position:relative;height:200px"><div class="dim"></div><p style="${H1}position:relative;color:rgba(255,255,255,.5)">배너</p></section>` },
  { kind: 'hold', name: 'body::before가 화면 전체의 배경을 그린다', design: BANNER('#808080'), html: `<style>body::before{content:'';position:fixed;inset:0;background:#000;z-index:-1}</style><p style="${H1}color:rgba(255,255,255,.5)">배너</p>` },
  { kind: 'hold', name: '위쪽 배너에 밀려 메뉴와 제목 가운데 어느 쪽인지 모른다', design: frame([ORDERS_H1([40, 100], box(40, 100, 140, 40))]), html: ORDERS.replace('<nav', '<div style="height:60px"></div><nav') },
  ...[70, 80, 90, 100].map((shift) => ({ kind: 'hold', name: `시안에 없는 메뉴 링크가 ${shift}px 밀려 제목 자리에 놓였다`, design: frame([ORDERS_H1([40, 100], box(40, 100, 140, 40))]), html: lower(shift, ORDERS) })),
  { kind: 'hold', name: '시안에 없는 작은 버튼이 버튼 프레임의 자리에 놓였다', design: frame([JOIN(100)]), html: `${PLAIN}${JOIN_AT(100, 'height:36px')}${JOIN_AT(400)}` },
  { kind: 'hold', name: 'div로 만든 버튼이 따로 있고 머리글 링크가 시안의 자리에 놓였다', design: frame([JOIN(100)]), html: `${PLAIN}<a href="#" style="position:absolute;left:60px;top:114px;background:#fff">가입</a><div style="${BTN}position:absolute;top:400px;text-align:center;line-height:48px">가입</div>` },
  { kind: 'hold', name: '시안에는 두 번 나오는 문구가 화면에는 한 번만 있다', design: ORDERS_BOTH, html: `${PLAIN}<nav style="padding:20px 40px"><a href="#">주문 내역</a></nav>` },
  { kind: 'hold', name: '시안과 화면에서 문구가 같은 두 요소의 순서가 다르다', design: ORDERS_BOTH, html: `${PLAIN}<main style="padding:40px"><h1 style="font-size:32px">주문 내역</h1><a href="#">주문 내역</a></main>` },
  { kind: 'hold', name: '안쪽 여백만으로 크기를 만든 ::before가 배경을 그린다', design: BANNER('#808080'), html: `<style>section{position:relative;height:200px}section::before{content:'';position:absolute;left:0;top:0;padding:100px 50%;background:#000}</style><section><p style="${H1}position:relative;color:rgba(255,255,255,.5)">배너</p></section>` },
  { kind: 'hold', name: '문서 흐름에 놓인 ::before가 배경을 그린다', design: BANNER('#808080'), html: `<style>section{height:200px}section::before{content:'';display:block;height:200px;margin-bottom:-200px;background:#000}</style><section><p style="${H1}position:relative;color:rgba(255,255,255,.5)">배너</p></section>` },
  { kind: 'hold', name: 'translate 속성으로 옮긴 ::before가 배경을 그린다', design: BANNER('#808080'), html: `<style>section{position:relative;height:200px}section::before{content:'';position:absolute;left:50%;top:50%;width:100%;height:100%;translate:-50% -50%;background:#000}</style><section><p style="${H1}position:relative;color:rgba(255,255,255,.5)">배너</p></section>` },
  { kind: 'hold', name: '카드 링크 안의 버튼 모양을 ::before가 그린다', design: frame([button('자세히 보기')]), html: `<style>span{position:relative;z-index:0}span::before{content:'';${LAYER}background:#06c;z-index:-1;border-radius:24px}</style><a href="#a" style="display:block;height:300px"><span style="${BTN}display:inline-block;background:none">자세히 보기</span></a>` },
  { kind: 'hold', name: '카드 링크 안의 버튼 모양을 box-shadow가 그린다', design: frame([button('자세히 보기', { fills: [] })]), html: `<a href="#a" style="display:block;height:300px"><span style="${BTN}display:inline-block;background:none;box-shadow:0 0 0 1px #06c">자세히 보기</span></a>` },
  { kind: 'hold', name: '문구가 웹 컴포넌트 안에 있다', design: WORD('제목'), html: '<div id="h"></div><script>h.attachShadow({mode:"open"}).innerHTML="<p>제목</p>"</script>' },
  { kind: 'hold', name: '문구를 CSS content로 그렸다', design: WORD('제목'), html: '<style>p::before{content:"제목"}</style><p></p>' },
  { kind: 'hold', name: '버튼 배경을 안쪽 요소가 그린다', design: frame([button('주문하기')]), html: `<button style="${BTN}background:none;position:relative"><i style="${LAYER}background:#06c;border-radius:24px"></i><span style="position:relative">주문하기</span></button>` },
  { kind: 'hold', name: '앞 단계 뒤에는 듣지 않고 새로 열면 듣는 버튼', design: frame([text(TITLE)]), requirements: '[클릭] 열기 -> 열렸습니다\n[클릭] 저장 -> 저장했습니다', html: OPEN_THEN_SAVE('<button onclick="window.opened=1;o.textContent=\'열렸습니다\'">열기</button><p id="o"></p>') },
  { kind: 'hold', name: '앞 단계가 주소에 #만 붙인 뒤 듣지 않는 버튼', design: frame([text(TITLE)]), requirements: '[클릭] 열기 -> 열렸습니다\n[클릭] 저장 -> 저장했습니다', html: OPEN_THEN_SAVE('<a href="#" onclick="window.opened=1;o.textContent=\'열렸습니다\'">열기</a><p id="o"></p>') }
];
