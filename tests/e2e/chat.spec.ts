import { expect, test, type Browser, type Page } from '@playwright/test';

const PASSWORD = 'TestPass123!';

function suffix() {
  return `${Date.now().toString(36).slice(-5)}${Math.floor(Math.random() * 900 + 100)}`;
}

async function registerUser(
  browser: Browser,
  displayName: string,
  prefix = 'user',
  beforeGoto?: (page: Page) => void,
) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  beforeGoto?.(page);
  const username = `${prefix}${suffix()}`.slice(0, 20);
  await page.goto('/');
  await page.getByRole('tab', { name: '注册新账号' }).click();
  await page.getByPlaceholder('3–20 位字母、数字或下划线').fill(username);
  await page.getByPlaceholder('大家会这样称呼你').fill(displayName);
  await page.getByPlaceholder('至少 8 位，给它一点安全感').fill(PASSWORD);
  await page.getByPlaceholder('再输入一次密码').fill(PASSWORD);
  await page.getByRole('button', { name: /创建账号并进入/ }).click();
  await expect(page.locator('.app-shell')).toBeVisible();
  await expect(page.locator('.chat-title-line h1')).toHaveText('大厅');
  return { context, page, username };
}

function messageRow(page: Page, text: string) {
  return page.locator('.message-row', { hasText: text }).last();
}

test('complete two-user realtime journey: messaging, files, channels, themes, offline queue', async ({ browser }) => {
  test.setTimeout(180000);
  const stamp = suffix();
  const displayA = `测试甲${stamp.slice(-3)}`;
  const displayB = `测试乙${stamp.slice(-3)}`;
  const A = await registerUser(browser, displayA, 'alpha');
  const B = await registerUser(browser, displayB, 'beta');
  const pageA = A.page;
  const pageB = B.page;
  const pageErrors: string[] = [];
  for (const page of [pageA, pageB]) {
    page.on('pageerror', (error) => pageErrors.push(error.message));
  }

  await test.step('new members sync into existing clients and messages arrive once', async () => {
    await expect(pageA.locator('.member-row', { hasText: displayB })).toBeVisible();
    const text = `第一条实时消息 ${stamp}`;
    await pageA.locator('.composer-input').fill(text);
    await pageA.locator('.composer-input').press('Enter');
    await expect(messageRow(pageA, text)).toBeVisible();
    await expect(messageRow(pageB, text)).toBeVisible();
    await expect(pageA.locator('.message-text').filter({ hasText: text })).toHaveCount(1);
    await expect(messageRow(pageA, text).locator('.message-receipt')).toContainText('已读');
  });

  let currentText = `第一条实时消息 ${stamp}`;
  await test.step('emoji reactions toggle in realtime', async () => {
    const rowB = messageRow(pageB, currentText);
    await rowB.hover();
    await rowB.getByRole('button', { name: '添加表情回应' }).click();
    await rowB.getByRole('button', { name: '用 👍 回应' }).click();
    await expect(messageRow(pageA, currentText).locator('.reaction-pill')).toContainText('👍');
    await expect(messageRow(pageA, currentText).locator('.reaction-pill')).toContainText('1');
  });

  await test.step('authors can edit their own message and peers see the edit', async () => {
    const rowA = messageRow(pageA, currentText);
    await rowA.hover();
    await rowA.getByRole('button', { name: '编辑消息' }).click();
    const editedText = `${currentText}（已编辑）`;
    await rowA.locator('.edit-box textarea').fill(editedText);
    await rowA.locator('.edit-box').getByRole('button', { name: /保存/ }).click();
    currentText = editedText;
    await expect(pageA.locator('.message-text').filter({ hasText: editedText })).toBeVisible();
    await expect(messageRow(pageB, editedText).locator('.edited-tag')).toBeVisible();
  });

  await test.step('reply quotes reference the original message', async () => {
    const rowB = messageRow(pageB, currentText);
    await rowB.hover();
    await rowB.getByRole('button', { name: '回复' }).click();
    await expect(pageB.locator('.composer-reply')).toContainText(`回复 ${displayA}`);
    const replyText = `收到，这是回复 ${stamp}`;
    await pageB.locator('.composer-input').fill(replyText);
    await pageB.locator('.composer-input').press('Enter');
    await expect(messageRow(pageA, replyText).locator('.reply-quote')).toContainText(currentText);
  });

  const dmText = `只有我们两个人能看到的私信 ${stamp}`;
  await test.step('start a private DM from the member panel', async () => {
    await pageA.getByRole('button', { name: `给 ${displayB} 发私信` }).click();
    await expect(pageA.locator('.chat-title-line h1')).toHaveText(displayB);
    await expect(pageB.locator('.dm-item', { hasText: displayA })).toBeVisible();
    await pageB.locator('.dm-item', { hasText: displayA }).click();
    await expect(pageB.locator('.chat-title-line h1')).toHaveText(displayA);
    await pageA.locator('.composer-input').fill(dmText);
    await pageA.locator('.composer-input').press('Enter');
    await expect(messageRow(pageB, dmText)).toBeVisible();
    await expect(messageRow(pageA, dmText)).toBeVisible();
  });

  await test.step('upload and send an image with caption', async () => {
    await pageA.locator('input[type=file]').setInputFiles('public/icons/icon-192.png');
    await expect(pageA.locator('.attachment-tray')).toContainText('已就绪');
    await pageA.locator('.composer-input').fill('看看这张图');
    await pageA.locator('.composer-input').press('Enter');
    await expect(messageRow(pageA, '看看这张图').locator('.message-image-wrap img')).toBeVisible();
    const imageB = messageRow(pageB, '看看这张图').locator('.message-image-wrap img');
    await expect(imageB).toBeVisible();
    await expect.poll(async () => imageB.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  });

  const channelName = `放映室${stamp.slice(-3)}`;
  await test.step('create a public channel, discover it and join from another account', async () => {
    await pageA.getByRole('button', { name: '新建频道' }).click();
    await expect(pageA.locator('.modal-head-copy h2')).toHaveText('创建一个新频道');
    await pageA.getByPlaceholder('例如：周末放映室').fill(channelName);
    await pageA.getByPlaceholder('这里适合聊些什么？').fill('端到端测试频道，欢迎加入。');
    await pageA.getByRole('button', { name: '选择图标 🚀' }).click();
    await pageA.locator('.modal-card').getByRole('button', { name: '创建频道' }).click();
    await expect(pageA.locator('.chat-title-line h1')).toHaveText(channelName);
    await pageA.locator('.composer-input').fill('频道第一条消息');
    await pageA.locator('.composer-input').press('Enter');
    await expect(messageRow(pageA, '频道第一条消息')).toBeVisible();

    await pageB.locator('.discover-item').click();
    await expect(pageB.locator('.modal-head-copy h2')).toHaveText('探索公开频道');
    const card = pageB.locator('.discover-card', { hasText: channelName });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: /加入/ }).click();
    await expect(pageB.locator('.chat-title-line h1')).toHaveText(channelName);
    await expect(messageRow(pageB, '频道第一条消息')).toBeVisible();
    await pageB.locator('.composer-input').fill('我加入啦，大家好');
    await pageB.locator('.composer-input').press('Enter');
    await expect(messageRow(pageA, '我加入啦，大家好')).toBeVisible();
  });

  await test.step('theme gallery applies a skin and persists it across reload', async () => {
    await pageA.locator('.chat-header-actions').getByRole('button', { name: '切换主题皮肤' }).click();
    await expect(pageA.locator('.theme-card')).toHaveCount(6);
    await pageA.getByTestId('theme-sakura').click();
    await expect(pageA.locator('html')).toHaveAttribute('data-theme', 'sakura');
    await pageA.locator('.modal-card').getByRole('button', { name: '关闭' }).click();
    await pageA.reload();
    await expect(pageA.locator('.app-shell')).toBeVisible();
    await expect(pageA.locator('html')).toHaveAttribute('data-theme', 'sakura');
    await expect(pageA.locator('.chat-title-line h1')).toHaveText(channelName);
  });

  const renamedA = `${displayA}新`;
  await test.step('profile changes broadcast to other connected users', async () => {
    await pageA.getByRole('button', { name: '个人设置' }).click();
    await expect(pageA.locator('.modal-head-copy h2')).toHaveText('个人资料与偏好');
    await pageA.locator('.profile-form input').first().fill(renamedA);
    await pageA.getByRole('button', { name: '选择头像 🦊' }).click();
    await pageA.locator('.modal-card').getByRole('button', { name: /保存更改/ }).click();
    await expect(pageA.locator('.user-card-copy strong')).toHaveText(renamedA);
    await expect(pageB.locator('.dm-item', { hasText: renamedA })).toBeVisible();
  });

  await test.step('command palette finds private message history and jumps to it', async () => {
    await pageA.keyboard.press('Control+k');
    const palette = pageA.locator('.palette-card');
    await expect(palette).toBeVisible();
    await palette.locator('input').fill('只有我们两个人');
    await expect(palette.locator('.palette-item', { hasText: '只有我们两个人' })).toBeVisible();
    await palette.locator('input').press('Enter');
    await expect(pageA.locator('.chat-title-line h1')).toHaveText(displayB);
    await expect(pageA.locator(`#msg-${await messageRow(pageA, dmText).getAttribute('data-message-id')}`)).toBeVisible();
  });

  const recallText = `这条消息将被撤回 ${stamp}`;
  await test.step('recall replaces the message for both participants', async () => {
    await pageB.locator('.dm-item', { hasText: renamedA }).click();
    await expect(pageB.locator('.chat-title-line h1')).toHaveText(renamedA);
    await pageA.locator('.composer-input').fill(recallText);
    await pageA.locator('.composer-input').press('Enter');
    await expect(messageRow(pageB, recallText)).toBeVisible();
    const rowA = messageRow(pageA, recallText);
    await rowA.hover();
    await rowA.getByRole('button', { name: '撤回消息' }).click();
    await pageA.locator('.modal-card').getByRole('button', { name: '撤回消息' }).click();
    await expect(messageRow(pageA, '这条消息已被撤回')).toBeVisible();
    await expect(messageRow(pageB, '这条消息已被撤回')).toBeVisible();
  });

  await test.step('messages composed while offline are queued and delivered after reconnect', async () => {
    await B.context.setOffline(true);
    await expect(pageB.locator('.connection-banner')).toBeVisible();
    const offlineText = `离线发送，恢复后送达 ${stamp}`;
    await pageB.locator('.composer-input').fill(offlineText);
    await pageB.locator('.composer-input').press('Enter');
    await expect(messageRow(pageB, offlineText)).toBeVisible();
    await expect(messageRow(pageB, offlineText).locator('.message-receipt')).toContainText('待联网发送', { timeout: 15000 });
    await B.context.setOffline(false);
    await expect(messageRow(pageA, offlineText)).toBeVisible({ timeout: 20000 });
    await expect(messageRow(pageB, offlineText).locator('.message-receipt')).not.toContainText('待联网发送', { timeout: 15000 });
  });

  expect(pageErrors).toEqual([]);
  await A.context.close();
  await B.context.close();
});

test('user-supplied html stays inert and mobile layout works', async ({ browser }) => {
  test.setTimeout(90000);
  const dialogs: string[] = [];
  const xssName = '<svg/onload=alert()>';
  const user = await registerUser(browser, xssName, 'xss', (page) => {
    page.on('dialog', async (dialog) => {
      dialogs.push(dialog.message());
      await dialog.dismiss();
    });
  });
  await user.page.locator('.composer-input').fill('<img src=x onerror=alert(1)> 只是文本');
  await user.page.locator('.composer-input').press('Enter');
  const ownRow = user.page.locator('.message-row.own', { hasText: '<img src=x onerror=alert(1)> 只是文本' });
  await expect(ownRow).toBeVisible();
  await expect(ownRow.locator('.message-text')).toHaveText('<img src=x onerror=alert(1)> 只是文本');
  await expect(user.page.locator('.user-card-copy strong')).toHaveText(xssName);
  await expect(user.page.locator('.member-row', { hasText: xssName })).toBeVisible();
  await user.page.waitForTimeout(500);
  expect(dialogs).toEqual([]);
  await expect(ownRow.locator('img')).toHaveCount(0);
  await user.context.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await mobile.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: /以游客身份快速体验/ }).click();
  await expect(page.locator('.app-shell')).toBeVisible();
  await expect(page.locator('.mobile-menu-btn')).toBeVisible();
  await page.locator('.mobile-menu-btn').click();
  await expect(page.locator('.sidebar')).toHaveClass(/sidebar-open/);
  await page.locator('.channel-item', { hasText: '设计灵感' }).click();
  await expect(page.locator('.chat-title-line h1')).toHaveText('设计灵感');
  await expect(page.locator('.sidebar')).not.toHaveClass(/sidebar-open/);
  await page.locator('.composer-input').fill('手机端也能顺畅聊天');
  await page.locator('.composer-input').press('Enter');
  await expect(messageRow(page, '手机端也能顺畅聊天')).toBeVisible();
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
  await mobile.close();
});

test('in-app changelog exposes current and both legacy histories', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');

  await page.getByRole('button', { name: '更新日志' }).click();
  await expect(page.locator('.modal-head-copy h2')).toHaveText('更新日志');
  await expect(page.locator('.changelog-card').first()).toContainText('2.0.0');
  await expect(page.locator('.changelog-card').first()).toContainText('当前版本');

  await page.getByTestId('changelog-tab-legacy0').click();
  await expect(page.locator('.changelog-card').first()).toContainText('0.1.8-alpha');
  await expect(page.locator('.changelog-card').first()).toContainText('CS2');
  await expect(page.locator('.changelog-card').last()).toContainText('0.0.1-alpha');
  await expect(page.locator('.changelog-list')).not.toContainText('hh15635182931');

  await page.getByTestId('changelog-tab-legacy1').click();
  await expect(page.locator('.changelog-card').first()).toContainText('Release 1.0.1');
  await expect(page.locator('.changelog-card').last()).toContainText('Beta v0.1.0');
  await page.locator('.modal-card').getByRole('button', { name: '关闭' }).click();

  await page.getByRole('button', { name: /以游客身份快速体验/ }).click();
  await expect(page.locator('.app-shell')).toBeVisible();
  await page.locator('.chat-header-actions').getByRole('button', { name: '更新日志' }).click();
  await expect(page.locator('.changelog-card').first()).toContainText('2.0.0');
  await page.getByTestId('changelog-tab-legacy0').click();
  await expect(page.locator('.changelog-card').first()).toContainText('0.1.8-alpha');
  expect(errors).toEqual([]);
  await context.close();
});
