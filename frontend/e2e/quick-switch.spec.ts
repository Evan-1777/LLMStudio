import { connectWithToken, expect, seedMockProviderViaApi, test } from './fixtures';

test('switches topics from the keyboard and keeps text drafts separate from files and temporary chats', async ({
  appUrl, page, upstream,
}) => {
  await seedMockProviderViaApi(appUrl, upstream.url);
  await connectWithToken(page, appUrl);
  await page.getByRole('button', { name: '选择模型' }).click();
  await page.getByRole('option', { name: /Mock Chat/ }).click();
  const input = page.getByLabel('消息输入框');
  const send = async (text: string) => {
    await input.fill(text);
    await page.getByRole('button', { name: '发送消息' }).click();
    await expect(page.getByText(new RegExp('Reply #\\d+ to: ' + text))).toBeVisible();
  };
  await send('Calendar');
  const first = page.url();
  await input.fill('agenda draft');
  await page.locator('.wb-composer input[type=file]').setInputFiles({
    name: 'agenda.txt', mimeType: 'text/plain', buffer: Buffer.from('Private'),
  });
  await expect(page.getByText('agenda.txt')).toBeVisible();
  await page.getByRole('button', { name: '新建话题' }).click();
  await expect(input).toHaveValue('');
  await expect(page.getByText('agenda.txt')).toHaveCount(0);
  await send('Reviews');
  await input.fill('review draft');
  await input.press('Control+k');
  const dialog = page.getByRole('dialog', { name: '快速切换' });
  const search = dialog.getByRole('combobox');
  await expect(search).toBeFocused();
  await search.fill('zzzzz');
  await expect(dialog.getByText('无匹配结果')).toBeVisible();
  await search.fill('calen');
  await expect(dialog.getByRole('option', { name: /Calendar/ })).toBeVisible();
  await search.press('Enter');
  await expect(page).toHaveURL(first);
  await expect(input).toHaveValue('agenda draft');
  await expect(page.getByText('agenda.txt')).toHaveCount(0);

  await page.getByRole('button', { name: '临时会话' }).click();
  await expect(input).toHaveValue('');
  await input.fill('private draft');
  await page.getByRole('button', { name: '退出临时会话' }).click();
  await expect(input).toHaveValue('');
  await page.getByRole('button', { name: '临时会话' }).click();
  await expect(input).toHaveValue('');
  await page.getByRole('button', { name: '快速切换', exact: true }).click();
  await dialog.getByRole('option', { name: /Reviews/ }).click();
  await expect(input).toHaveValue('review draft');

  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole('button', { name: /快速切换，Reviews/ }).click();
  await expect(search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(input).toHaveValue('review draft');
  await page.getByRole('button', { name: '更多消息操作' }).first().click();
  await expect(page.getByRole('menuitem', { name: '删除消息' })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
