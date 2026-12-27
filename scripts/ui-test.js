const { chromium } = require("playwright");
const assert = require("node:assert/strict");

module.exports = async function testUI(origin) {
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
  page.setDefaultTimeout(9000);
  const dialogs = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.dismiss();
  });
  page.on("pageerror", (err) => console.error(err.message));
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  const role = (value) => page.locator("#account").selectOption(String(value));
  async function funded(title) {
    await click("Новая сделка");
    await page.fill('[name="title"]', title);
    await page.fill('[name="price"]', "0.125");
    await click("Создать сделку");
    await page.getByText("История сделки", { exact: true }).waitFor();
    await role(2);
    await click("Оплатить");
    await page.getByRole("button", { name: "Открыть спор" }).waitFor();
  }
  try {
    await page.goto(origin);
    await funded("Ноутбук");
    await page.fill("textarea", "Платёж отправлен");
    await click("Отправить");
    await page.getByText("Платёж отправлен", { exact: true }).waitFor();
    await role(1);
    await page.getByText("Платёж отправлен", { exact: true }).waitFor();
    await click("Подтвердить отправку");
    await role(2);
    await click("Подтвердить получение");
    await page.locator(".Completed").waitFor();
    await page.reload();
    await funded("Камера");
    await click("Открыть спор");
    await role(0);
    await click("Панель арбитра");
    await page.getByRole("heading", { name: "Панель арбитра" }).waitFor();
    assert.deepEqual(await page.locator(".case-summary strong").allTextContents(), [
      "1",
      "0",
      "0.125 ETH",
    ]);
    await page.locator(".arbitration button.row").click();
    await click("Вернуть покупателю");
    await page.locator(".Refunded").waitFor();
    await page.reload();
    await funded("Микрофон");
    await click("Открыть спор");
    await role(0);
    await click("Выплатить продавцу");
    await page.locator(".Completed").waitFor();
    await click("Панель арбитра");
    assert.deepEqual(await page.locator(".case-summary strong").allTextContents(), ["0", "2", "0 ETH"]);
    assert.equal(await page.locator(".arbitration button.row").count(), 2);
    await page.reload();
    await click("Мои продажи");
    assert.equal(await page.locator("button.row").count(), 3);
    await click("Мои покупки");
    assert.equal(await page.locator("button.row").count(), 0);
    await role(2);
    await page.locator("#account:enabled").waitFor();
    await click("Мои покупки");
    await page.getByText("Ждут оплаты").waitFor();
    assert.equal(await page.locator("button.row").count(), 3);
    await role(1);
    await page.locator("#account:enabled").waitFor();
    await click("Новая сделка");
    await page.fill('[name="title"]', "Заказ на отмену");
    await page.fill('[name="price"]', "0.4");
    await click("Создать сделку");
    await click("Отменить сделку");
    await page.locator(".Cancelled").waitFor();
    await click("Мои сделки");
    await page.getByLabel("Поиск").fill("Заказ");
    await page.getByLabel("Статус").selectOption("Cancelled");
    assert.equal(await page.locator("button.row").count(), 1);
    await click("Профиль");
    await page.fill('[name="name"]', "Иван");
    await click("Сохранить");
    await page.getByText("Имя сохранено").waitFor();
    await click("Обзор");
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(dialogs, [], "Unexpected browser dialogs");
    console.log(
      "OK: Chrome, seller, buyer, arbiter, payment, both rulings, cancellation, filters, profile, mobile width",
    );
  } catch (error) {
    console.error((await page.locator("body").innerText()).slice(0, 800));
    throw error;
  } finally {
    await browser.close();
  }
};
