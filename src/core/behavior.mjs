/**
 * 요구사항 단계를 실제 화면에서 실행합니다.
 * 결과 상태는 passed / failed / inconclusive(판정 보류)입니다. passed 필드는 기존 API와 맞추려고 함께 둡니다.
 */

const APPEAR_MS = 2500;
const ACTION_MS = 3000;

const visibleText = (page, text) => page.getByText(text, { exact: false }).filter({ visible: true }).first();
const isShown = (page, text) => visibleText(page, text).isVisible().catch(() => false);

async function appears(page, text, dialogs) {
  const shown = await visibleText(page, text).waitFor({ state: 'visible', timeout: APPEAR_MS }).then(() => true, () => false);
  return shown || dialogs.some((message) => message.includes(text));
}

async function firstVisible(candidates) {
  for (const candidate of candidates) {
    const visible = candidate.filter({ visible: true });
    if (await visible.count() > 0) return visible.first();
  }
  return null;
}

/** 본문에 같은 문구가 있어도 누를 수 있는 요소를 먼저 고릅니다. */
function findTrigger(page, name) {
  const roles = ['button', 'link', 'tab', 'menuitem', 'checkbox', 'radio'];
  return firstVisible([
    ...roles.map((role) => page.getByRole(role, { name, exact: true })),
    ...roles.map((role) => page.getByRole(role, { name })),
    page.getByText(name, { exact: true }),
    page.getByText(name)
  ]);
}

function findField(page, label) {
  const quoted = JSON.stringify(label);
  return firstVisible([
    page.getByLabel(label, { exact: true }),
    page.getByLabel(label),
    page.getByPlaceholder(label),
    page.locator(`input[name*=${quoted}], textarea[name*=${quoted}], select[name*=${quoted}]`)
  ]);
}

async function closeOpenDialog(page) {
  const close = page.locator('dialog[open], [role="dialog"]').getByRole('button', { name: '닫기' }).filter({ visible: true }).first();
  if (await close.isVisible().catch(() => false)) await close.click({ timeout: 1000 }).catch(() => {});
}

const passed = (observed) => ({ status: 'passed', observed });
const failed = (observed) => ({ status: 'failed', observed });
const inconclusive = (observed) => ({ status: 'inconclusive', observed });

/** 빈 입력란에 보이는 placeholder도 화면에 표시된 문구입니다. */
const appearsOnPage = async (page, text) => await appears(page, text, [])
  || page.getByPlaceholder(text).and(page.locator(':placeholder-shown')).filter({ visible: true }).first().isVisible();

async function runVisible({ page, reload }, step) {
  if (await appearsOnPage(page, step.targetText)) return passed(`"${step.targetText}" 요소가 화면에 보입니다.`);
  // 앞 단계가 화면을 바꿔 놓았을 수 있으므로 처음 상태에서 한 번 더 확인합니다.
  await reload();
  return await appearsOnPage(page, step.targetText)
    ? passed(`"${step.targetText}" 요소가 화면에 보입니다.`)
    : failed(`"${step.targetText}" 요소를 화면에서 찾지 못했습니다.`);
}

/** 지금 화면에서 동작을 한 번 실행합니다. clicked는 버튼을 실제로 눌렀는지를 뜻합니다. */
async function attemptAction({ page, dialogs }, step) {
  let clicked = false;
  try {
    if (step.type === 'input_submit') {
      const field = await findField(page, step.fieldLabel);
      if (!field) return { clicked, outcome: failed(`"${step.fieldLabel}" 입력란을 찾지 못했습니다.`) };
      const isSelect = await field.evaluate((el) => el.tagName === 'SELECT');
      if (isSelect) await field.selectOption(step.value, { timeout: ACTION_MS });
      else await field.fill(step.value, { timeout: ACTION_MS });
    }

    const trigger = await findTrigger(page, step.triggerText);
    if (!trigger) return { clicked, outcome: failed(`"${step.triggerText}" 버튼을 화면에서 찾지 못했습니다.`) };
    dialogs.length = 0;
    await trigger.click({ timeout: ACTION_MS });
    clicked = true;

    const action = step.type === 'input_submit'
      ? `"${step.fieldLabel}=${step.value}" 입력 후 "${step.triggerText}"`
      : `"${step.triggerText}"`;
    const ok = await appears(page, step.expectText, dialogs);
    await closeOpenDialog(page);
    const outcome = ok
      ? passed(`${action} 클릭 뒤 "${step.expectText}" 문구가 나타났습니다.`)
      : failed(`${action} 클릭 뒤 "${step.expectText}" 문구가 나타나지 않았습니다.`);
    return { clicked, outcome };
  } catch (err) {
    if (page.isClosed()) throw err;
    return { clicked, outcome: failed(explainError(err)) };
  }
}

/** 화면이 바뀌지 않는 #이동은 같은 주소로 봅니다. #/처럼 화면을 바꾸는 경로는 다른 주소입니다. */
const screenUrl = (page) => page.url().replace(/#(?![/!]).*$/, '');

/**
 * 앞 단계가 남긴 화면(이동한 페이지, 열린 창, 입력값)에서 실패했다면 처음 상태에서 한 번 더 실행합니다.
 * 검수하던 화면에서 버튼을 실제로 눌렀는데 듣지 않았고 새로 연 뒤에만 들으면, 숨은 결함일 수 있어 보류합니다.
 * 이미 처음 상태였다면 다시 하지 않으므로, 처음에 실패하는 버튼이 재시도로 통과되지는 않습니다.
 */
async function runAction(session, step) {
  const { page, reload } = session;
  // 기대 문구가 누르기 전부터 보이면 동작이 없어도 통과로 보입니다. 처음 상태로 되돌려 다시 확인합니다.
  const alreadyShown = inconclusive(`"${step.expectText}" 문구가 동작 전부터 화면에 있어 동작의 결과인지 가릴 수 없습니다. 동작 뒤에만 나타나는 문구로 바꿔 주세요.`);
  if (await isShown(page, step.expectText)) {
    await reload();
    if (await isShown(page, step.expectText)) return alreadyShown;
  }

  const startedFresh = session.fresh;
  const onAuditedPage = screenUrl(page) === session.auditedUrl;
  session.fresh = false;
  const first = await attemptAction(session, step);
  if (first.outcome.status === 'passed' || startedFresh) return first.outcome;

  await reload();
  if (await isShown(page, step.expectText)) return alreadyShown;
  session.fresh = false;
  const second = await attemptAction(session, step);
  // 앞 단계가 있어야만 버튼이 보이는 화면이라면, 버튼을 실제로 눌러 본 쪽의 설명이 정확합니다.
  if (first.clicked && !second.clicked) return first.outcome;
  if (second.outcome.status !== 'passed') return second.outcome;
  if (first.clicked && onAuditedPage) {
    return inconclusive(`앞 단계에 이어서 "${step.triggerText}" 버튼을 눌렀을 때는 "${step.expectText}" 문구가 나타나지 않았고, 화면을 새로 연 뒤에는 나타났습니다. 앞 단계 뒤에 버튼이 듣지 않는 결함인지 직접 확인해 주세요.`);
  }
  return passed(`${second.outcome.observed} 앞 단계가 남긴 화면에서는 실행되지 않아 처음 화면을 다시 열어 확인했습니다.`);
}

function explainError(err) {
  return /Timeout/.test(err.message)
    ? '요소가 비활성 상태이거나 다른 요소에 가려져 조작할 수 없습니다.'
    : `실행 오류: ${err.message.split('\n')[0]}`;
}

export async function runBehaviorSteps(page, steps, { reload, onStep = () => {} }) {
  const dialogs = [];
  const onDialog = (dialog) => {
    dialogs.push(dialog.message());
    // 삭제 확인 같은 되돌릴 수 없는 창에는 동의하지 않습니다.
    const answer = ['alert', 'beforeunload'].includes(dialog.type()) ? dialog.accept() : dialog.dismiss();
    answer.catch(() => {});
  };
  page.on('dialog', onDialog);
  // fresh는 다시 연 뒤 아무 동작도 하지 않은 화면이라는 뜻입니다.
  const session = {
    page,
    dialogs,
    fresh: true,
    auditedUrl: screenUrl(page),
    reload: async () => {
      await reload();
      session.fresh = true;
    }
  };

  const results = [];
  for (const [index, step] of steps.entries()) {
    onStep(index + 1, steps.length);
    let outcome;
    try {
      if (step.type === 'manual') {
        outcome = inconclusive('자동으로 실행할 수 없는 문장입니다. [클릭] 버튼 이름 -> 기대 문구 형식으로 바꾸거나 직접 확인해 주세요.');
      } else if (step.type === 'visible') {
        outcome = await runVisible(session, step);
      } else {
        outcome = await runAction(session, step);
      }
    } catch (err) {
      if (page.isClosed()) throw err;
      outcome = failed(explainError(err));
    }
    results.push({ ...step, ...outcome, passed: outcome.status === 'passed' });
  }
  page.off('dialog', onDialog);
  return results;
}
