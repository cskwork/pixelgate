// src/core/probe.mjs 사본입니다. 직접 고치지 말고 npm run build:site 를 실행하세요.
/**
 * 화면 안에서 실행되는 실측 코드. 판정은 하지 않고 "보이는 값"만 돌려줍니다.
 *
 * createProbe는 문자열로 직렬화되어 Playwright 페이지에 주입되고, 사이트 체험판에서는 iframe의 window를
 * 받아 그대로 실행됩니다. 그래서 바깥 변수나 import를 참조하면 안 됩니다.
 */
export function createProbe(win) {
  const doc = win.document;
  const INTERACTIVE = 'button,a[href],input,select,textarea,summary,[role="button"],[role="link"],[role="tab"]';
  const squash = (text) => (text || '').replace(/\s+/g, ' ').trim();
  // 시안의 줄바꿈이 구현에서 <br>이나 공백으로 바뀌어도 같은 문구로 봅니다.
  const compact = (text) => (text || '').replace(/\s+/g, '');
  const round1 = (n) => Math.round(n * 10) / 10;

  function isFadedOut(el) {
    for (let cur = el; cur; cur = cur.parentElement) {
      if (Number(win.getComputedStyle(cur).opacity) === 0) return true;
    }
    return false;
  }

  function isVisible(el) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    // 화면 낭독기에만 들려주려고 1px 상자에 넣어 둔 문구는 눈에 보이지 않습니다.
    if (rect.width <= 1 && rect.height <= 1) return false;
    if (win.getComputedStyle(el).visibility !== 'visible') return false;
    return !isFadedOut(el);
  }

  function pageRect(el) {
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.x + win.scrollX),
      y: Math.round(r.y + win.scrollY),
      width: Math.round(r.width),
      height: Math.round(r.height)
    };
  }

  /** 개발자가 바로 찾을 수 있도록 문서에서 하나만 가리키는 선택자를 만듭니다. */
  function selectorOf(el) {
    const unique = (sel) => {
      try { return doc.querySelectorAll(sel).length === 1; } catch { return false; }
    };
    const esc = win.CSS.escape;
    for (const attr of ['data-qa-id', 'data-testid']) {
      const value = el.getAttribute(attr);
      if (value && unique(`[${attr}=${JSON.stringify(value)}]`)) return `[${attr}=${JSON.stringify(value)}]`;
    }
    if (el.id && unique(`#${esc(el.id)}`)) return `#${esc(el.id)}`;

    let path = '';
    for (let cur = el; cur && cur !== doc.documentElement; cur = cur.parentElement) {
      if (path && cur.id && unique(`#${esc(cur.id)} > ${path}`)) return `#${esc(cur.id)} > ${path}`;
      const tag = cur.tagName.toLowerCase();
      const cls = Array.from(cur.classList).slice(0, 2).map((c) => `.${esc(c)}`).join('');
      const siblings = cur.parentElement
        ? Array.from(cur.parentElement.children).filter((s) => s.tagName === cur.tagName)
        : [cur];
      const step = tag + cls;
      const plain = path ? `${step} > ${path}` : step;
      if (unique(plain)) return plain;
      const nth = siblings.length > 1 ? `:nth-of-type(${siblings.indexOf(cur) + 1})` : '';
      path = path ? `${step}${nth} > ${path}` : `${step}${nth}`;
      if (unique(path)) return path;
    }
    return path || el.tagName.toLowerCase();
  }

  /** rgb 외의 표기(oklch, lab, color-mix 결과 등)는 캔버스로 sRGB 값을 구합니다. */
  let ctx = null;
  function toRgba(css) {
    const m = css.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/);
    if (m) {
      const alpha = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
      return [Number(m[1]), Number(m[2]), Number(m[3]), alpha];
    }
    if (!ctx) {
      const canvas = doc.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }
    if (!ctx || !win.CSS.supports('color', css)) return null;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  }

  /** 반투명한 색을 아래 색 위에 겹친 결과. 아래도 반투명하면 결과의 투명도까지 계산합니다. */
  function over(top, bottom) {
    const alpha = top[3] + bottom[3] * (1 - top[3]);
    if (alpha === 0) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / alpha).concat(alpha);
  }

  const paints = (cs) => cs.backgroundImage !== 'none' || (toRgba(cs.backgroundColor)?.[3] ?? 1) > 0;

  /** rect 가운데 other가 덮은 비율 */
  function coveredRatio(rect, other) {
    const width = Math.min(rect.right, other.right) - Math.max(rect.left, other.left);
    const height = Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top);
    return width > 0 && height > 0 ? (width * height) / (rect.width * rect.height) : 0;
  }

  /** 절대 위치인 ::before, ::after가 놓이는 기준 상자의 왼쪽 위. 요소 자신이 기준이 아닐 수도 있습니다. */
  function pseudoOrigin(el, position) {
    if (position === 'fixed') return { x: 0, y: 0 };
    for (let cur = el; cur; cur = cur.parentElement) {
      const cs = win.getComputedStyle(cur);
      if (cs.position === 'static' && cs.transform === 'none') continue;
      const r = cur.getBoundingClientRect();
      return { x: r.left + cur.clientLeft - cur.scrollLeft, y: r.top + cur.clientTop - cur.scrollTop };
    }
    return { x: -win.scrollX, y: -win.scrollY };
  }

  /** "50% 10px"처럼 가로와 세로를 함께 적은 값을 px로 바꿉니다. 세로를 생략했으면 second를 씁니다. */
  const pair = (value, width, height, second) => {
    const [x, y = second] = value.split(' ');
    return [[x, width], [y, height]].map(([v, size]) => (v.endsWith('%') ? size / 100 : 1) * parseFloat(v));
  };

  /** ::before나 ::after가 그린 배경의 상자들. 절대 위치이거나, 블록 안에 블록으로 놓인 것만 자리를 구할 수 있습니다. */
  function pseudoLayers(el) {
    return ['::before', '::after'].flatMap((pseudo) => {
      const cs = win.getComputedStyle(el, pseudo);
      if (['none', 'normal'].includes(cs.content)) return [];
      const px = (name) => parseFloat(cs[name]) || 0;
      const lifted = ['absolute', 'fixed'].includes(cs.position);
      const host = win.getComputedStyle(el);
      if (!lifted && !(cs.display === 'block' && ['block', 'inline-block', 'flow-root', 'list-item'].includes(host.display))) return [];
      if (Number(cs.opacity) === 0 || cs.visibility !== 'visible' || !paints(cs) || isFadedOut(el)) return [];

      // width와 height는 안쪽 여백과 테두리를 뺀 값일 수 있습니다.
      const extra = (sides) => (cs.boxSizing === 'border-box' ? 0
        : sides.reduce((sum, side) => sum + px(`padding${side}`) + px(`border${side}Width`), 0));
      const w = px('width') + extra(['Left', 'Right']);
      const h = px('height') + extra(['Top', 'Bottom']);
      let origin;
      if (lifted) origin = pseudoOrigin(el, cs.position);
      else {
        const r = el.getBoundingClientRect();
        const inset = (side) => (parseFloat(host[`border${side}Width`]) || 0) + (parseFloat(host[`padding${side}`]) || 0);
        origin = {
          x: r.left + inset('Left'),
          y: pseudo === '::before' ? r.top + inset('Top') : r.bottom - inset('Bottom') - px('marginBottom') - h - px('marginTop')
        };
      }
      const move = new win.DOMMatrix(cs.transform === 'none' ? '' : cs.transform);
      const [scaleX, scaleY] = cs.scale === 'none' ? [1, 1] : pair(cs.scale, 1, 1, cs.scale.split(' ')[0]);
      const [shiftX, shiftY] = cs.translate === 'none' ? [0, 0] : pair(cs.translate, w, h, '0px');
      const width = w * Math.abs(move.a * scaleX);
      const height = h * Math.abs(move.d * scaleY);
      const x = origin.x + px('left') + px('marginLeft') + move.e + shiftX + (w - width) / 2;
      const y = origin.y + px('top') + px('marginTop') + move.f + shiftY + (h - height) / 2;
      return width > 0 && height > 0 ? [{ left: x, top: y, right: x + width, bottom: y + height, width, height }] : [];
    });
  }

  /** 배경이나 그림을 그리는 상자 목록. 실측 한 번에 한 번만 모읍니다. */
  let layerCache = null;
  function paintedLayers() {
    layerCache ||= Array.from(doc.querySelectorAll('html,body,body *')).flatMap((el) => {
      const own = (el.matches('img,svg,canvas,video,iframe') || paints(win.getComputedStyle(el))) && isVisible(el);
      return [
        ...(own ? [{ el, rect: el.getBoundingClientRect() }] : []),
        ...pseudoLayers(el).map((rect) => ({ el, rect, pseudo: true }))
      ];
    });
    return layerCache;
  }

  /**
   * 비쳐 보이는 색 뒤에 조상의 배경이 아닌 것이 그려져 있는지 봅니다. root는 색이 비쳐 보이는 가장 바깥 조상입니다.
   * 모서리에 겹친 배지처럼 조금만 겹친 것은 셈하지 않습니다.
   */
  function hasLayerBehind(el, root, rect) {
    return paintedLayers().some((layer) => {
      if (!root.contains(layer.el) || (layer.el.contains(el) && !layer.pseudo)) return false;
      if (!el.contains(layer.el)) return coveredRatio(rect, layer.rect) > 0.1;
      return (root !== el || layer.el === el) && coveredRatio(rect, layer.rect) >= 0.5;
    });
  }

  /**
   * 요소 위에 색을 칠했을 때 사람이 실제로 보는 색. opacity는 브라우저처럼 요소와 그 안의 내용을
   * 하나로 합친 뒤에 적용하므로, 안쪽부터 "배경과 겹치기 → opacity"를 반복합니다.
   * 이미지, 그라데이션, 조상이 아닌 요소가 비쳐 보이면 한 가지 색으로 정할 수 없으므로 null입니다.
   */
  function paintedOver(el, color, rect) {
    let painted = color;
    let seenThrough = null;
    for (let cur = el; cur; cur = cur.parentElement) {
      const cs = win.getComputedStyle(cur);
      if (painted[3] < 1) {
        const background = toRgba(cs.backgroundColor);
        if (!background || cs.backgroundImage !== 'none') return null;
        seenThrough = cur;
        painted = over(painted, background);
      }
      painted = [painted[0], painted[1], painted[2], painted[3] * Number(cs.opacity)];
    }
    if (seenThrough && hasLayerBehind(el, seenThrough, rect)) return null;
    return `rgb(${over(painted, [255, 255, 255, 1]).slice(0, 3).map(Math.round).join(', ')})`;
  }

  /** 글자가 실제로 차지한 상자. 입력란처럼 글자 노드가 없으면 요소 상자를 씁니다. */
  function textRect(el) {
    const range = doc.createRange();
    range.selectNodeContents(el);
    const rect = range.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 ? rect : el.getBoundingClientRect();
  }

  /** textOpacity는 ::placeholder처럼 글자에만 따로 걸린 투명도입니다. */
  function paintedTextColor(el, cs, textOpacity) {
    const fill = toRgba(cs.webkitTextFillColor || cs.color);
    if (!fill) return null;
    fill[3] *= textOpacity;
    return fill[3] === 0 ? null : paintedOver(el, fill, textRect(el));
  }

  const inFlowChildren = (el) => Array.from(el.children)
    .filter((c) => isVisible(c) && !['absolute', 'fixed'].includes(win.getComputedStyle(c).position));

  /** gap 속성으로 만들었든 margin으로 만들었든, 눈에 보이는 첫 두 자식 사이의 거리를 잽니다. */
  function visualGap(el) {
    const [first, second] = inFlowChildren(el).map((c) => c.getBoundingClientRect());
    if (!second) return null;
    const horizontal = second.left - first.right;
    const vertical = second.top - first.bottom;
    const gap = Math.max(horizontal, vertical);
    return gap >= 0 ? gap : null;
  }

  /** 위 형제 요소와의 실제 거리. margin 겹침과 부모 gap을 함께 반영합니다. */
  function spaceAbove(el) {
    let prev = el.previousElementSibling;
    while (prev && !isVisible(prev)) prev = prev.previousElementSibling;
    if (prev) {
      const gap = el.getBoundingClientRect().top - prev.getBoundingClientRect().bottom;
      if (gap >= 0) return gap;
    }
    return parseFloat(win.getComputedStyle(el).marginTop) || 0;
  }

  /** 알약형(9999px)과 50% 표기를 화면에 그려지는 반지름으로 바꿉니다. */
  function paintedRadius(cs, rect) {
    const raw = cs.borderTopLeftRadius;
    const shorter = Math.min(rect.width, rect.height);
    const px = raw.includes('%') ? (parseFloat(raw) / 100) * shorter : parseFloat(raw) || 0;
    return Math.min(px, shorter / 2);
  }

  /** 줄바꿈이 한글 어절 한가운데에서 일어난 첫 위치를 찾습니다. */
  function findBrokenWord(el) {
    const range = doc.createRange();
    for (const node of el.childNodes) {
      if (node.nodeType !== 3) continue;
      const text = node.data.slice(0, 2000);
      for (const m of text.matchAll(/[가-힣]{2,}/g)) {
        let firstTop = null;
        for (let i = 0; i < m[0].length; i += 1) {
          range.setStart(node, m.index + i);
          range.setEnd(node, m.index + i + 1);
          const rect = range.getBoundingClientRect();
          if (rect.height === 0) break;
          if (firstTop === null) firstTop = rect.top;
          else if (rect.top - firstTop > rect.height / 2) return `${m[0].slice(0, i)} / ${m[0].slice(i)}`;
        }
      }
    }
    return null;
  }

  const TEXT_FIELD = 'textarea,input:not([type="submit"],[type="button"],[type="reset"],[type="checkbox"],[type="radio"],[type="range"],[type="color"],[type="file"],[type="image"],[type="hidden"])';

  function measure(el) {
    const cs = win.getComputedStyle(el);
    // 빈 입력란에 보이는 글자의 모양은 ::placeholder가 정합니다.
    const showsPlaceholder = el.matches(TEXT_FIELD) && !el.value;
    const textStyle = showsPlaceholder ? win.getComputedStyle(el, '::placeholder') : cs;
    const rect = el.getBoundingClientRect();
    return {
      fontSize: parseFloat(textStyle.fontSize),
      fontWeight: parseInt(textStyle.fontWeight, 10) || 400,
      color: paintedTextColor(el, textStyle, showsPlaceholder ? Number(textStyle.opacity) : 1),
      backgroundColor: paintedOver(el, [0, 0, 0, 0], rect),
      height: round1(rect.height),
      halfShortSide: Math.min(rect.width, rect.height) / 2,
      borderRadius: paintedRadius(cs, rect),
      gap: visualGap(el),
      marginTop: spaceAbove(el),
      paddingTop: parseFloat(cs.paddingTop) || 0,
      wordBreak: cs.wordBreak,
      brokenWord: findBrokenWord(el)
    };
  }

  /** 요소에 지금 그려진 글자. 입력란은 값이나 placeholder, 선택 상자는 고른 항목입니다. */
  function shownText(el) {
    if (el.matches('input[type="submit"],input[type="button"],input[type="reset"]')) return el.value;
    if (el.matches(TEXT_FIELD)) {
      if (!el.value) return el.placeholder;
      return el.type === 'password' ? '' : el.value;
    }
    if (el.matches('select')) return Array.from(el.selectedOptions, (o) => o.text).join('');
    return el.textContent;
  }

  /** 문서에 적힌 글자나 text-transform이 바꿔 그린 글자가 시안의 문구와 같은지 봅니다. */
  function reads(el, written, wanted) {
    const text = compact(written);
    if (text === wanted) return true;
    if (text.length !== wanted.length || text.toLowerCase() !== wanted.toLowerCase()) return false;
    const transform = win.getComputedStyle(el).textTransform;
    return (transform === 'uppercase' && text.toUpperCase() === wanted) || (transform === 'lowercase' && text.toLowerCase() === wanted);
  }

  const hasText = (el, wanted) => reads(el, shownText(el), wanted);

  /** 자식 요소 옆에 바로 적힌 글자. "구매 <span>12,000원</span>"에서 "구매"를 그리는 것은 바깥 요소입니다. */
  function hasOwnText(el, wanted) {
    if (el.childElementCount === 0 || el.matches('select,textarea')) return false;
    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => compact(n.data));
    return own.concat(own.join('')).some((text) => reads(el, text, wanted));
  }

  const drawsText = (el, wanted) => hasText(el, wanted) || hasOwnText(el, wanted);

  /** 화면에 보이는 글자를 줄 단위로 모읍니다. 문구가 문장의 일부로만 있는지 가릴 때 씁니다. */
  let lineCache = null;
  function shownLines() {
    lineCache ||= doc.body.innerText.split('\n')
      .concat(Array.from(doc.querySelectorAll('input,textarea')).filter(isVisible).map(shownText))
      .map(compact)
      .filter(Boolean);
    return lineCache;
  }

  /** 문구가 한 줄의 일부이거나 이어진 여러 줄과 같은지 봅니다. */
  function isPartOfText(wanted) {
    const lines = shownLines();
    return lines.some((line, start) => {
      if (line.includes(wanted)) return true;
      let joined = line;
      for (let i = start + 1; i < lines.length && joined.length < wanted.length && wanted.startsWith(joined); i += 1) joined += lines[i];
      return joined === wanted;
    });
  }

  /** 웹 컴포넌트 안의 글자와 CSS content로 그린 글자는 보이지만 요소로 잴 수 없습니다. */
  function isOutsideDom(wanted, root = doc.body) {
    return Array.from(root.querySelectorAll('*')).some((el) => {
      if (el.shadowRoot && (compact(el.shadowRoot.textContent).includes(wanted) || isOutsideDom(wanted, el.shadowRoot))) return true;
      return ['::before', '::after'].some((pseudo) => (
        compact(win.getComputedStyle(el, pseudo).content).replace(/"/g, '').includes(wanted) && isVisible(el)
      ));
    });
  }

  /** 컨트롤에 보이는 글자 전체. 숨긴 안내 문구는 빼고 셉니다. */
  function visibleTextOf(el) {
    if (el.matches('input')) return compact(shownText(el));
    const walker = doc.createTreeWalker(el, win.NodeFilter.SHOW_TEXT);
    let text = '';
    while (walker.nextNode()) if (isVisible(walker.currentNode.parentElement)) text += walker.currentNode.data;
    return compact(text);
  }

  /**
   * 버튼 프레임과 짝이 되는 컨트롤. 카드 링크 안의 버튼 모양 글자처럼 컨트롤이 그 문구보다 큰 것을
   * 담고 있으면 버튼의 치수와 비교할 수 없으므로 null입니다.
   */
  function controlFor(el, wanted) {
    // 입력란 문구는 프레임 전체가 아니라 그 안의 한 요소일 때가 많아 프레임의 짝으로 쓰지 않습니다.
    const control = el.matches(`select,${TEXT_FIELD}`) ? null : el.closest(INTERACTIVE);
    if (!control || !reads(control, visibleTextOf(control), wanted)) return null;
    for (let cur = el; cur !== control && control.contains(cur); cur = cur.parentElement) {
      const cs = win.getComputedStyle(cur);
      if (paints(cs) || parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== 'none') return null;
      if (pseudoLayers(cur).some((layer) => coveredRatio(cur.getBoundingClientRect(), layer) >= 0.5)) return null;
    }
    return control;
  }

  function elementsWithText(wanted) {
    const hits = [];
    const walker = doc.createTreeWalker(doc.body, win.NodeFilter.SHOW_ELEMENT);
    for (let el = walker.nextNode(); el; el = walker.nextNode()) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName)) continue;
      if (!drawsText(el, wanted) && compact(el.placeholder) !== wanted) continue;
      // 고른 항목의 글자는 option이 아니라 선택 상자가 그립니다.
      if (el.tagName === 'OPTION' && hits.includes(el.closest('select'))) continue;
      // 같은 글자를 감싼 바깥 요소가 아니라 글자를 직접 그리는 가장 안쪽 요소만 씁니다.
      const parentIndex = hits.findIndex((h) => h.contains(el) && !hasOwnText(h, wanted));
      if (parentIndex >= 0) hits.splice(parentIndex, 1);
      hits.push(el);
    }
    return hits;
  }

  /** 짝을 잘못 골랐을 때 판정이 달라지는 겉모습 */
  function lookOf(el) {
    const cs = win.getComputedStyle(el);
    const outer = el.closest(INTERACTIVE) || el;
    const box = win.getComputedStyle(outer);
    let opacity = 1;
    for (let cur = el; cur; cur = cur.parentElement) opacity *= Number(win.getComputedStyle(cur).opacity);
    return [cs.fontSize, cs.fontWeight, cs.color, opacity, box.backgroundColor, box.borderRadius, Math.round(outer.getBoundingClientRect().height)].join();
  }

  /**
   * 버튼 프레임의 치수와 견줄 요소. 컨트롤로 짝지을 수 없어도 버튼 모양을 그린 요소가 있으면 그것을 씁니다.
   * div로 만든 버튼이 따로 있는데 문구가 같은 다른 링크를 결함으로 올리지 않기 위해서입니다.
   */
  function shapeFor(el, wanted) {
    const control = controlFor(el, wanted);
    for (let cur = el; !control && cur && reads(cur, visibleTextOf(cur), wanted); cur = cur.parentElement) {
      if (paints(win.getComputedStyle(cur))) return cur;
    }
    return control;
  }

  /**
   * 요소가 시안의 값과 어긋난 정도. 0이면 어떤 허용오차로도 결함이 나오지 않습니다.
   * 짝을 고르는 데만 쓰고, 결함인지는 rules.mjs가 판정합니다.
   */
  const measured = new Map();
  function misfit(layer, el, wanted) {
    const target = layer.textMatch ? el : shapeFor(el, wanted);
    if (!target) return Infinity;
    if (!measured.has(target)) measured.set(target, measure(target));
    const actual = measured.get(target);
    let sum = 0;
    for (const [prop, expected] of Object.entries(layer.expected || {})) {
      const value = actual[prop];
      if (value === null || value === undefined) continue;
      if (prop === 'wordBreak') {
        sum += value !== expected && (actual.brokenWord || value === 'break-all') ? 1 : 0;
      } else if (/color/i.test(prop)) {
        const [a, b] = [toRgba(expected), toRgba(value)];
        const distance = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0;
        sum += distance > 5 ? distance / 442 : 0;
      } else if (prop === 'fontWeight') {
        sum += Math.abs(value - expected) > 100 ? Math.abs(value - expected) / 1000 : 0;
      } else {
        const goal = prop === 'borderRadius' ? Math.min(expected, actual.halfShortSide) : expected;
        const gap = Math.abs(value - goal);
        sum += gap > (prop === 'fontSize' ? 0.5 : 1) ? Math.min(1, gap / Math.max(goal, 1)) : 0;
      }
    }
    return sum;
  }

  /** 글자가 그려진 자리의 가운데. 문서 좌표입니다. */
  function textCenter(el) {
    const r = textRect(el);
    return { x: r.left + win.scrollX + r.width / 2, y: r.top + win.scrollY + r.height / 2, width: r.width };
  }

  /** 위에서 아래로, 같은 줄에서는 왼쪽에서 오른쪽으로 늘어놓습니다. */
  function inReadingOrder(items, centerOf) {
    let row = 0;
    let rowY = null;
    return items.map((item) => ({ item, ...centerOf(item) }))
      .sort((a, b) => a.y - b.y)
      .map((entry) => {
        if (rowY === null || entry.y - rowY > 10) {
          row += 1;
          rowY = entry.y;
        }
        return { ...entry, row };
      })
      .sort((a, b) => a.row - b.row || a.x - b.x)
      .map(({ item }) => item);
  }

  /**
   * 시안에서의 위치와 가장 가까운 글자. 요소 상자는 글자보다 훨씬 넓을 수 있어 글자가 그려진 자리로 재고, 시안의
   * 글상자가 넓을 때도 맞도록 왼쪽, 가운데, 오른쪽 가운데 가장 잘 맞는 선을 씁니다.
   * 모습이 다른 후보와의 거리가 두 배도 차이 나지 않으면 어느 쪽인지 알 수 없으므로 null입니다.
   */
  function nearestToDesign(candidates, box) {
    const scale = doc.documentElement.clientWidth / box.frameWidth;
    const [best, ...others] = candidates.map((el) => {
      const center = textCenter(el);
      const sideways = [-0.5, 0, 0.5].map((side) => Math.abs(center.x + center.width * side - (box.x + box.width * side) * scale));
      return { el, distance: Math.hypot(Math.min(...sideways), center.y - box.y * scale) };
    }).sort((a, b) => a.distance - b.distance);
    const unclear = others.some((o) => o.distance < best.distance * 2 && lookOf(o.el) !== lookOf(best.el));
    return unclear ? null : best.el;
  }

  /**
   * 문구가 같은 시안 레이어들과 화면의 후보들을 한꺼번에 짝짓습니다. 정하지 못한 레이어는 null입니다.
   * 수가 같으면 읽는 순서로 하나씩, 다르면 가장 가까운 자리로 고릅니다. 화면이 시안보다 아래로 밀리면 엉뚱한 요소가
   * 시안의 자리에 정확히 놓일 수 있으므로, 고른 짝이 시안과 다를 때는 더 잘 맞는 상대가 있는지 확인합니다.
   */
  function pairUp(layers, candidates, wanted) {
    let picks;
    if (candidates.length === 1) picks = layers.map(() => candidates[0]);
    else if (layers.length === candidates.length && layers.every((l) => l.box)) {
      const ordered = inReadingOrder(candidates, textCenter);
      const byLayer = new Map(inReadingOrder(layers, (l) => ({ x: l.box.x, y: l.box.y })).map((layer, i) => [layer, ordered[i]]));
      picks = layers.map((layer) => byLayer.get(layer));
    } else picks = layers.map((layer) => (layer.box ? nearestToDesign(candidates, layer.box) : null));

    const spec = (layer) => JSON.stringify(layer.expected);
    return picks.map((el, i) => {
      if (!el) return null;
      const layer = layers[i];
      const own = misfit(layer, el, wanted);
      if (own === 0) return el;
      const takenBy = (other) => layers.filter((l, j) => j !== i && picks[j] === other);
      // 기준이 다른 두 레이어가 한 요소를 가리키면 덜 맞는 쪽은 잘못 고른 것입니다.
      if (takenBy(el).some((l) => spec(l) !== spec(layer) && misfit(l, el, wanted) <= own)) return null;
      const better = candidates.some((other) => {
        const fit = other === el ? own : misfit(layer, other, wanted);
        // 다른 레이어의 제 짝인 요소는 이 레이어의 짝이 될 수 없습니다.
        return fit < own && !takenBy(other).some((l) => misfit(l, other, wanted) <= fit);
      });
      return better ? null : el;
    });
  }

  /** 선택자나 data-qa-id로 요소가 정해진 레이어. 문구로 찾아야 하면 null입니다. */
  function locateDirectly(node) {
    if (node.selector) {
      const el = doc.querySelector(node.selector);
      if (!el) return { state: 'missing' };
      return isVisible(el) ? { state: 'found', el } : { state: 'hidden' };
    }
    const tagged = Array.from(doc.querySelectorAll('[data-qa-id]'))
      .filter((el) => [node.id, node.label].includes(el.getAttribute('data-qa-id')) && isVisible(el));
    if (tagged.length === 1) return { state: 'found', el: tagged[0] };
    return node.textMatch || node.innerText ? null : { state: 'unmapped' };
  }

  /** 문구가 같은 글자 레이어들, 또는 문구가 같은 버튼 프레임들의 요소를 찾습니다. */
  function locateByText(layers, wanted) {
    const isText = Boolean(layers[0].textMatch);
    const all = elementsWithText(wanted);
    // 값이 채워진 입력란의 placeholder는 문서에 있어도 화면에는 보이지 않습니다.
    const visible = all.filter((el) => isVisible(el) && drawsText(el, wanted));
    if (visible.length === 0) {
      let state = 'unmapped';
      if (isText && all.length > 0) state = 'hidden';
      else if (isText && isPartOfText(wanted)) state = 'partial';
      else if (isText) state = isOutsideDom(wanted) ? 'outside' : 'missing';
      return layers.map(() => ({ state }));
    }
    return pairUp(layers, visible, wanted).map((el) => {
      if (!el) return { state: 'ambiguous' };
      const target = isText ? el : controlFor(el, wanted);
      return target ? { state: 'found', el: target } : { state: 'unmapped' };
    });
  }

  function locateAll(nodes) {
    const located = new Map();
    const groups = new Map();
    for (const node of nodes) {
      const direct = locateDirectly(node);
      if (direct) {
        located.set(node, direct);
        continue;
      }
      const wanted = compact(node.textMatch || node.innerText);
      const key = `${node.textMatch ? 'text' : 'frame'}:${wanted}`;
      if (!groups.has(key)) groups.set(key, { wanted, layers: [] });
      groups.get(key).layers.push(node);
    }
    for (const { wanted, layers } of groups.values()) {
      locateByText(layers, wanted).forEach((result, i) => located.set(layers[i], result));
    }
    return located;
  }

  function measureNodes(nodes) {
    const located = locateAll(nodes);
    return nodes.map((node) => {
      const { state, el } = located.get(node);
      if (state !== 'found') return { node, state };
      return {
        node,
        state,
        selector: node.selector || selectorOf(el),
        interactive: el.matches(INTERACTIVE),
        rect: pageRect(el),
        actual: measure(el)
      };
    });
  }

  /** 문장 속 링크는 터치 크기 기준의 예외입니다(WCAG 2.5.8 Inline). */
  function isInlineLink(el) {
    if (el.tagName !== 'A' || win.getComputedStyle(el).display !== 'inline') return false;
    return squash(el.parentElement?.textContent).length > squash(el.textContent).length;
  }

  function targetHeight(el) {
    const own = el.getBoundingClientRect().height;
    const labels = Array.from(el.labels || []);
    const isToggle = el.matches('input[type="checkbox"],input[type="radio"]');
    return isToggle ? Math.max(own, ...labels.map((l) => l.getBoundingClientRect().height)) : own;
  }

  /** 입력란과 선택 상자는 안에 글자가 없거나 선택지가 모두 섞여 나오므로 라벨로 부릅니다. */
  function controlName(el) {
    const isField = el.matches('input,select,textarea');
    const names = [el.labels?.[0]?.textContent, el.getAttribute('aria-label'), el.placeholder, el.name];
    return squash((isField ? names.find(Boolean) : el.textContent) || el.getAttribute('aria-label')).slice(0, 24);
  }

  /** 인용문은 24자까지만 쓰되, 끊긴 단어가 더 뒤에 있으면 앞을 줄여 그 단어가 보이게 합니다. */
  function quoteAround(text, word) {
    const end = text.indexOf(word) + word.length;
    return end <= 24 ? text.slice(0, 24) : `…${text.slice(end - 24, end).replace(/^\S*\s/, '')}`;
  }

  const clipsOverflow = (el) => win.getComputedStyle(el).overflowX !== 'visible';

  function measureViewport() {
    const root = doc.documentElement;
    const viewportWidth = root.clientWidth;
    // 뷰포트에 overflow hidden/clip이 걸리면 사용자가 가로로 스크롤할 수 없습니다.
    const rootOverflow = win.getComputedStyle(root).overflowX;
    const viewportOverflow = rootOverflow === 'visible' && doc.body
      ? win.getComputedStyle(doc.body).overflowX
      : rootOverflow;
    const scrollable = !['hidden', 'clip'].includes(viewportOverflow);
    const overflowPx = scrollable ? Math.max(0, root.scrollWidth - viewportWidth) : 0;

    const clipped = [];
    const smallTargets = [];
    const smallFonts = [];
    const badHangulWrap = [];

    for (const el of doc.body ? doc.body.querySelectorAll('*') : []) {
      if (!isVisible(el)) continue;
      const rect = el.getBoundingClientRect();
      const item = () => ({ selector: selectorOf(el), text: squash(el.textContent).slice(0, 24), rect: pageRect(el) });

      if (overflowPx > 0 && clipped.length < 5 && rect.right + win.scrollX > viewportWidth + 1) {
        const childIsWider = Array.from(el.children).some((c) => c.getBoundingClientRect().right >= rect.right - 1);
        let insideScroller = false;
        for (let cur = el.parentElement; cur && cur !== doc.body && cur !== root; cur = cur.parentElement) {
          if (clipsOverflow(cur)) insideScroller = true;
        }
        if (!childIsWider && !insideScroller) clipped.push({ ...item(), right: Math.round(rect.right) });
      }

      if (el.matches(INTERACTIVE) && !el.disabled && !isInlineLink(el) && rect.width > 1) {
        const height = targetHeight(el);
        if (height < 43.5) smallTargets.push({ ...item(), text: controlName(el), height: Math.round(height) });
      }

      const ownText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.data.trim());
      if (ownText) {
        const fontSize = parseFloat(win.getComputedStyle(el).fontSize);
        if (fontSize < 14) smallFonts.push({ ...item(), fontSize: round1(fontSize) });
        const brokenWord = findBrokenWord(el);
        if (brokenWord) badHangulWrap.push({ ...item(), text: quoteAround(squash(el.textContent), brokenWord.replace(' / ', '')), brokenWord, wordBreak: win.getComputedStyle(el).wordBreak });
      }
    }
    return { overflowPx, clipped, smallTargets, smallFonts, badHangulWrap };
  }

  return { measureNodes, measureViewport };
}
