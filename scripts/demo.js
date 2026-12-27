// Populate a fresh local chain through real contract calls.
module.exports = async function demo(contract, seller, buyer) {
  const { parseEther } = require("ethers");
  const s = contract.connect(seller),
    b = contract.connect(buyer);
  for (const [title, price, status] of [
    ["Дизайн мобильного приложения", "0.35", "done"],
    ["Sony WH-1000XM5", "0.08", "dispute"],
    ["Разработка лендинга", "0.24", "shipped"],
    ["MacBook Air M2", "0.52", "paid"],
    ["Объектив Sigma 35 мм", "0.16", "new"],
  ]) {
    const value = parseEther(price);
    await (await s.create(buyer.address, value, title)).wait();
    const id = await contract.count();
    if (status === "new") continue;
    await (await b.fund(id, { value })).wait();
    if (status === "paid") continue;
    await (await s.ship(id)).wait();
    if (status === "done") await (await b.confirm(id)).wait();
    if (status === "dispute") await (await b.dispute(id)).wait();
  }
};
