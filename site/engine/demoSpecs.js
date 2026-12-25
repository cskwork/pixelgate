// src/core/demoSpecs.mjs 사본입니다. 직접 고치지 말고 npm run build:site 를 실행하세요.
/**
 * 내장 데모 시안. 네트워크와 파일 접근이 없어 브라우저(site/engine)에서도 그대로 씁니다.
 */

function buildCommerceMockupSvg() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640" viewBox="0 0 960 640">
    <rect width="960" height="640" fill="#FFFFFF"/>
    <rect width="960" height="64" fill="#F5F5F7"/>
    <text x="40" y="39" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="18" font-weight="700" fill="#1D1D1F">모던키친 스토어</text>
    <text x="760" y="39" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="15" fill="#57575C">배송안내   고객센터</text>
    <rect x="40" y="96" width="420" height="420" rx="16" fill="#F5F5F7" stroke="#E5E5EA"/>
    <rect x="120" y="176" width="260" height="220" rx="12" fill="#E5E7EB"/>
    <text x="250" y="294" text-anchor="middle" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="16" font-weight="600" fill="#57575C">세라믹 드립 주전자 시안 (420×420)</text>
    <text x="500" y="124" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="14" font-weight="600" fill="#0066CC">스페셜티 홈카페</text>
    <text x="500" y="160" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="24" font-weight="700" fill="#1D1D1F">북유럽 무광 세라믹 핸드드립 주전자 세트</text>
    <text x="500" y="204" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="28" font-weight="700" fill="#1D1D1F">68,000원</text>
    <text x="500" y="236" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="15" fill="#57575C">무료배송 · 내일(월) 도착 예정 · 10% 첫 구매 쿠폰</text>
    <rect x="500" y="268" width="420" height="56" rx="12" fill="#F5F5F7" stroke="#D1D5DB"/>
    <text x="520" y="302" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="15" fill="#1D1D1F">수량: 1개  (최소 1개 이상)</text>
    <rect x="500" y="340" width="198" height="48" rx="10" fill="#F5F5F7" stroke="#C7C7CC"/>
    <text x="599" y="370" text-anchor="middle" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="16" font-weight="600" fill="#1D1D1F">장바구니 담기</text>
    <rect x="710" y="340" width="210" height="48" rx="10" fill="#0066CC"/>
    <text x="815" y="370" text-anchor="middle" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="16" font-weight="600" fill="#FFFFFF">바로 구매하기</text>
    <rect x="500" y="404" width="420" height="44" rx="10" fill="#FFFFFF" stroke="#D1D5DB"/>
    <text x="710" y="432" text-anchor="middle" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="15" font-weight="600" fill="#1D1D1F">10% 할인 쿠폰 적용</text>
    <rect x="500" y="468" width="420" height="48" rx="10" fill="#F5F5F7"/>
    <text x="520" y="498" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="14" fill="#57575C">토큰 기준: 제목 24px / 가격 28px / 버튼높이 48px / 간격 12px</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildAdminMockupSvg() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640" viewBox="0 0 960 640">
    <rect width="960" height="640" fill="#F5F5F7"/>
    <rect x="24" y="24" width="200" height="592" rx="16" fill="#FFFFFF" stroke="#E5E5EA"/>
    <text x="48" y="68" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="18" font-weight="700" fill="#1D1D1F">정산 어드민</text>
    <rect x="40" y="92" width="168" height="44" rx="10" fill="#E8F2FC"/>
    <text x="56" y="120" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="15" font-weight="600" fill="#0066CC">정산 내역</text>
    <text x="56" y="168" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="15" fill="#57575C">세금계산서</text>
    <rect x="248" y="24" width="688" height="592" rx="16" fill="#FFFFFF" stroke="#E5E5EA"/>
    <text x="280" y="72" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="24" font-weight="700" fill="#1D1D1F">월별 정산 관리</text>
    <rect x="760" y="42" width="144" height="48" rx="10" fill="#0066CC"/>
    <text x="832" y="72" text-anchor="middle" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="16" font-weight="600" fill="#FFFFFF">정산서 내려받기</text>
    <rect x="280" y="112" width="624" height="88" rx="12" fill="#F5F5F7"/>
    <text x="304" y="148" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="14" fill="#57575C">이번 달 정산 예정액</text>
    <text x="304" y="182" font-family="-apple-system, Apple SD Gothic Neo, sans-serif" font-size="24" font-weight="700" fill="#1D1D1F">14,820,000원</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const DEMO_SPECS = {
  'commerce-detail': {
    id: 'commerce-detail',
    name: '커머스 상품 상세페이지 (피그마 기준 시안 v2.4)',
    sourceUrl: 'demo://commerce-detail',
    defaultTargetPath: '/demo/commerce',
    referenceWidth: 960,
    referenceImageDataUrl: buildCommerceMockupSvg(),
    figmaComments: [
      '[요소] 바로 구매하기 버튼이 화면에 표시되어야 함',
      '[클릭] 장바구니 담기 -> 장바구니에 상품이 담겼습니다',
      '[클릭] 10% 할인 쿠폰 적용 -> 61,200원',
      '[입력] 수량=0 후 바로 구매하기 -> 수량은 1개 이상 입력해 주세요'
    ],
    nodes: [
      {
        id: '101:12',
        label: '상품 제목',
        selector: '[data-qa-id="product-title"]',
        token: 'typo/title-lg',
        expected: {
          fontSize: 24,
          fontWeight: 700,
          color: '#1D1D1F',
          wordBreak: 'keep-all'
        }
      },
      {
        id: '101:18',
        label: '판매가',
        selector: '[data-qa-id="product-price"]',
        token: 'typo/price-xl',
        expected: {
          fontSize: 28,
          fontWeight: 700,
          color: '#1D1D1F'
        }
      },
      {
        id: '101:24',
        label: '배송 안내 문구',
        selector: '[data-qa-id="delivery-meta"]',
        token: 'typo/body-meta',
        expected: {
          fontSize: 15,
          color: '#57575C',
          marginTop: 12
        }
      },
      {
        id: '101:30',
        label: '장바구니·구매 버튼 묶음',
        selector: '[data-qa-id="cta-group"]',
        token: 'space/cta-gap',
        expected: {
          gap: 12,
          marginTop: 20
        }
      },
      {
        id: '101:31',
        label: '장바구니 담기 버튼',
        selector: '[data-qa-id="btn-cart"]',
        token: 'control/height-primary',
        expected: {
          height: 48,
          borderRadius: 10,
          fontSize: 16
        }
      },
      {
        id: '101:32',
        label: '바로 구매하기 버튼',
        selector: '[data-qa-id="btn-buy"]',
        token: 'color/accent-primary',
        expected: {
          height: 48,
          backgroundColor: '#0066CC',
          color: '#FFFFFF',
          borderRadius: 10,
          fontSize: 16
        }
      },
      {
        id: '101:40',
        label: '쿠폰 적용 버튼',
        selector: '[data-qa-id="btn-coupon"]',
        token: 'control/height-secondary',
        expected: {
          height: 44,
          fontSize: 15,
          borderRadius: 10
        }
      }
    ]
  },
  'admin-dashboard': {
    id: 'admin-dashboard',
    name: '정산 어드민 대시보드 (피그마 기준 시안 v1.2)',
    sourceUrl: 'demo://admin-dashboard',
    defaultTargetPath: '/demo/admin',
    referenceWidth: 960,
    referenceImageDataUrl: buildAdminMockupSvg(),
    figmaComments: [
      '[요소] 정산서 내려받기 버튼이 화면에 표시되어야 함',
      '[클릭] 정산서 내려받기 -> 정산서 내보내기 준비가 완료되었습니다',
      '[클릭] 미정산 필터 -> 정산 대기 2건'
    ],
    nodes: [
      {
        id: '202:01',
        label: '페이지 제목',
        selector: '[data-qa-id="admin-title"]',
        token: 'typo/title-lg',
        expected: {
          fontSize: 24,
          fontWeight: 700,
          color: '#1D1D1F',
          wordBreak: 'keep-all'
        }
      },
      {
        id: '202:05',
        label: '정산서 내려받기 버튼',
        selector: '[data-qa-id="btn-export"]',
        token: 'color/accent-primary',
        expected: {
          height: 48,
          backgroundColor: '#0066CC',
          color: '#FFFFFF',
          fontSize: 16
        }
      },
      {
        id: '202:09',
        label: '요약 금액 카드',
        selector: '[data-qa-id="summary-card"]',
        token: 'space/card-padding',
        expected: {
          paddingTop: 20,
          borderRadius: 12
        }
      }
    ]
  }
};
