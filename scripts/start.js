const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
const { ethers } = require("ethers");
const artifact = require("../artifacts/contracts/SafeDeal.sol/SafeDeal.json");

const ui = process.argv.includes("--ui");
const testing = ui || process.argv.includes("--test");
const port = testing ? "18545" : "8545";
const rpc = "http://127.0.0.1:" + port;
const origin = testing ? "http://127.0.0.1:18080" : "http://127.0.0.1:8080";
const url = origin + "/api/deals";
const children = [];

function stop(code) {
  for (const child of children) child.kill();
  process.exit(code);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
function launch(cmd, args, env = process.env) {
  const child = spawn(cmd, args, { env, stdio: ["ignore", "ignore", "inherit"] });
  children.push(child);
  child.on("error", (err) => {
    console.error(err);
    stop(1);
  });
  child.on("exit", (code) => stop(code || 1));
}
async function ready(address, options) {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(address, options)).ok) return;
    } catch {}
    await delay(150);
  }
  throw Error("Unavailable: " + address);
}
async function test(contract, seller, buyer) {
  const s = contract.connect(seller),
    b = contract.connect(buyer);
  const read = async (path) => (await fetch(url + path)).json();
  assert.deepEqual(await read(""), []);
  const base = origin;
  for (const path of [
    "/docs/",
    "/docs/swagger-ui.css",
    "/docs/swagger-ui-bundle.js",
    "/openapi.json",
    "/api/health",
  ]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    await response.arrayBuffer();
  }
  for (const id of [1, 2]) {
    await (await s.create(buyer.address, 123n, "Ноутбук")).wait();
    await (await b.fund(id, { value: 123n })).wait();
  }
  await (await s.ship(1)).wait();
  await (await b.confirm(1)).wait();
  async function waitForStatus(id, expected) {
    for (let i = 0; i < 60; i++) {
      const deal = await read("/" + id);
      if (deal.status === expected) return;
      await delay(100);
    }
    throw Error("Sync timeout: " + expected);
  }
  await waitForStatus(1, "Completed");
  await require("./api-test")(contract, seller, buyer, waitForStatus);
  const deals = await read("?account=" + buyer.address);
  assert.deepEqual(
    deals.map((d) => d.status),
    ["Completed", "Refunded"],
  );
  assert.equal(deals[0].amountWei, "123");
  assert.equal(deals[0].title, "Ноутбук");
  assert.deepEqual(
    (await read("/2")).history.map((e) => e.status),
    ["Created", "Funded", "Disputed", "Refunded"],
  );
  assert.deepEqual(await read("?account=" + ethers.ZeroAddress), []);
  assert.equal((await fetch(url + "/3")).status, 404);
  assert.equal((await fetch(url + "?account=no")).status, 400);
  console.log("OK: payouts, refund, history, filters, HTTP errors");
}

async function main() {
  launch(process.execPath, [
    require.resolve("hardhat/internal/cli/cli"),
    "node",
    "--hostname",
    "127.0.0.1",
    "--port",
    port,
  ], { ...process.env, SAFEDEAL_LOCAL_NONCES: testing ? "0" : "1" });
  await ready(rpc, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
  });
  const provider = new ethers.JsonRpcProvider(rpc);
  const [arbiter, seller, buyer] = await provider.listAccounts();
  const contract = await new ethers.ContractFactory(artifact.abi, artifact.bytecode, arbiter).deploy();
  await contract.waitForDeployment();
  if (process.argv.includes("--demo")) await require("./demo")(contract, seller, buyer);
  console.log("Contract", contract.target, "Arbiter", arbiter.address);
  launch("./dist/api", [], {
    ...process.env,
    CONTRACT_ADDRESS: contract.target,
    ARBITER: await contract.arbiter(),
    NETWORK_ID: require("node:crypto").randomUUID(),
    RPC_URL: rpc,
    SAFEDEAL_TEST: testing ? "1" : "0",
  });
  await ready(url);
  if (process.env.CHECK_DOCS === "1") {
    const browser = await require("playwright").chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage();
      await page.goto(origin + "/docs/");
      await page.waitForSelector(".opblock", { timeout: 10000 });
      assert.equal(await page.locator(".opblock").count(), 12);
      console.log("OK: 12 operations in Swagger UI");
    } finally {
      await browser.close();
    }
  }
  if (testing) {
    if (ui) await require("./ui-test")(origin);
    else await test(contract, seller, buyer);
    stop(0);
  }
}
main().catch((err) => {
  console.error(err);
  stop(1);
});
