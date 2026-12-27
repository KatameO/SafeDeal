require("@nomicfoundation/hardhat-ethers");
require("solidity-coverage");
const { subtask, extendProvider } = require("hardhat/config");
const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require("hardhat/builtin-tasks/task-names");

// Use the compiler installed from package-lock.json, including offline.
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD).setAction(async ({ solcVersion }) => ({
  compilerPath: require.resolve("solc/soljson.js"),
  isSolcJs: true,
  version: solcVersion,
  longVersion: require("solc").version()
}));
module.exports = { solidity: "0.8.28" };

if (process.env.SAFEDEAL_LOCAL_NONCES === "1") {
  extendProvider(async (provider, config, network) => {
    if (network !== "hardhat" || config.networks.hardhat.chainId !== 31337) return provider;
    return require("./scripts/local-nonces")(provider, "data/local-nonces.json");
  });
}
