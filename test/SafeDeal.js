const assert = require("node:assert/strict");
const { ethers } = require("hardhat");

describe("SafeDeal", function () {
  let c, s, b, seller, buyer;
  const balance = a => ethers.provider.getBalance(a);
  const fund = () => b.fund(1, { value: 100n });
  beforeEach(async function () {
    [, seller, buyer] = await ethers.getSigners();
    c = await ethers.deployContract("SafeDeal");
    s = c.connect(seller);
    b = c.connect(buyer);
    await s.create(buyer.address, 100n, "Laptop");
  });

  it("rejects invalid participants and terms", async function () {
    await assert.rejects(c.create(buyer.address, 1, "X"), /Arbiter/);
    await assert.rejects(s.create(seller.address, 1, "X"), /Buyer/);
    await assert.rejects(s.create(ethers.ZeroAddress, 1, "X"), /Buyer/);
    await assert.rejects(s.create(buyer.address, 0, "X"), /Details/);
    await assert.rejects(s.create(buyer.address, 1, ""), /Details/);
  });
  it("only seller can cancel before payment", async function () {
    await assert.rejects(b.cancel(1), /Cannot cancel/);
    await s.cancel(1);
    await assert.rejects(fund(), /Cannot fund/);
    assert.equal((await c.deals(1)).status, 6n);
  });
  it("checks depositor and exact value", async function () {
    await assert.rejects(s.fund(1, {value:100}), /Cannot fund/);
    await assert.rejects(b.fund(1, {value:99}), /Amount/);
    await fund();
    await assert.rejects(fund(), /Cannot fund/);
    await assert.rejects(s.cancel(1), /Cannot cancel/);
    assert.equal(await balance(c.target), 100n);
  });
  it("pays seller only once after shipment", async function () {
    await assert.rejects(s.ship(1), /Cannot ship/);
    await fund();
    await assert.rejects(b.confirm(1), /Cannot confirm/);
    await assert.rejects(b.ship(1), /Cannot ship/);
    await s.ship(1);
    await assert.rejects(s.confirm(1), /Cannot confirm/);
    const before = await balance(seller.address);
    await b.confirm(1);
    assert.equal(await balance(seller.address), before + 100n);
    await assert.rejects(b.confirm(1), /Cannot confirm/);
  });
  it("refunds buyer under arbitration", async function () {
    await assert.rejects(b.dispute(1), /Cannot dispute/);
    await fund();
    await assert.rejects(c.resolve(1, false), /No dispute/);
    await assert.rejects(c.dispute(1), /Participant/);
    await b.dispute(1);
    await assert.rejects(s.resolve(1, true), /Arbiter/);
    const before = await balance(buyer.address);
    await c.resolve(1, false);
    assert.equal(await balance(buyer.address), before + 100n);
    await assert.rejects(c.resolve(1, false), /No dispute/);
  });
  it("seller may dispute after shipping", async function () {
    await fund();
    await s.ship(1);
    await s.dispute(1);
    const before = await balance(seller.address);
    await c.resolve(1, true);
    assert.equal(await balance(seller.address), before + 100n);
  });
});
