/** CLI와 MCP를 자식 프로세스로 시험할 때 Figma API 응답만 바꿉니다. 문구는 데모 화면에 있는 것을 씁니다. */
const realFetch = globalThis.fetch;
const children = Array.from({ length: 126 }, (_, i) => ({ id: `t${i}`, type: 'TEXT', name: '구매 버튼 문구', characters: '바로 구매하기', style: { fontSize: 16 } }));
const document = { id: '1:1', type: 'FRAME', name: '화면', absoluteBoundingBox: { x: 0, y: 0, width: 1280, height: 800 }, children };

globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('https://api.figma.com/')) return realFetch(url, options);
  if (String(url).includes('/nodes?')) return Response.json({ name: '큰 시안', nodes: { '1:1': { document } } });
  return Response.json({ images: {}, comments: [] });
};
