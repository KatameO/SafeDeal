const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ethers, network } = require("hardhat");
const localNonces = require("../scripts/local-nonces");

describe("Local wallet nonce", function () {
  it("restores the next nonce and funds returning wallets after reset", async function () {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "safe-nonce-"));
    const file = path.join(dir, "wallets.json");
    const request = (args) => network.provider.request(args);
    const wallet = ethers.Wallet.createRandom();
    const snapshot = await network.provider.send("evm_snapshot");
    try {
      const node = await localNonces({ request }, file);
      const send = async nonce => node.request({
        method: "eth_sendRawTransaction",
        params: [await wallet.signTransaction({
          chainId: 31337, nonce, to: wallet.address, gasLimit: 21000, gasPrice: 10000000000n, type: 0,
        })],
      });
      await network.provider.send("hardhat_setBalance", [wallet.address, "0x1000000000000000"]);
      await send(0);
      await assert.rejects(send(3));
      assert.deepEqual(JSON.parse(fs.readFileSync(file)), { [wallet.address]: 1 });
    } finally {
      await network.provider.send("evm_revert", [snapshot]);
    }
    const clean = await network.provider.send("evm_snapshot");
    try {
      const [demo] = await network.provider.send("eth_accounts");
      const balance = address => network.provider.send("eth_getBalance", [address, "latest"]);
      const original = await balance(demo);
      fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file)), [demo]: 1 }));
      await localNonces({ request }, file);
      assert.equal(BigInt(await balance(wallet.address)), ethers.parseEther("10"));
      assert.equal(await balance(demo), original);
      assert.equal(await network.provider.send("eth_getTransactionCount", [wallet.address, "latest"]), "0x1");
    } finally {
      await network.provider.send("evm_revert", [clean]);
      fs.rmSync(dir, { recursive: true });
    }
  });
});
