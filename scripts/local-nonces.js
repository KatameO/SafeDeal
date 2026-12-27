const fs = require("node:fs");
const path = require("node:path");
const { Transaction, toQuantity, getAddress, parseEther } = require("ethers");

const startingBalance = toQuantity(parseEther("10"));

// A fresh Hardhat chain reuses chain ID 31337. Wallets may still remember
// mined transactions from the previous run. Keep only the next sender nonce.
module.exports = async function localNonces(provider, file) {
  const request = provider.request.bind(provider);
  const rpc = (method, ...params) => request({ method, params });
  const managed = new Set((await rpc("eth_accounts")).map(getAddress));
  const next = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  for (const [address, nonce] of Object.entries(next)) {
    if (managed.has(getAddress(address))) continue;
    if (!Number.isSafeInteger(nonce) || nonce < 1) throw Error("Invalid nonce in " + file);
    await rpc("hardhat_setNonce", address, toQuantity(nonce));
    await rpc("hardhat_setBalance", address, startingBalance);
  }

  provider.request = async (args) => {
    if (args.method !== "eth_sendRawTransaction") return request(args);
    try {
      return await request(args);
    } finally {
      // A mined revert consumes a nonce too. A rejected signature does not.
      try {
        const { from } = Transaction.from(args.params[0]);
        if (from && !managed.has(from)) {
          const count = Number(await rpc("eth_getTransactionCount", from, "latest"));
          if (count > (next[from] || 0)) {
            next[from] = count;
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file + ".tmp", JSON.stringify(next), { mode: 0o600 });
            fs.renameSync(file + ".tmp", file);
          }
        }
      } catch (error) {
        console.warn("Cannot save local wallet nonce:", error.message);
      }
    }
  };
  return provider;
};
