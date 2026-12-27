const assert = require("node:assert/strict");

async function request(path, { method = "GET", token, body, status = 200 } = {}) {
  const response = await fetch("http://127.0.0.1:18080/api" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, status, method + " " + path);
  if (status !== 204) return response.json();
}

async function login(account) {
  const challenge = await request("/auth/challenge", {
    method: "POST",
    body: { address: account.address },
  });
  const body = { nonce: challenge.nonce, signature: await account.signMessage(challenge.message) };
  const { token } = await request("/auth/login", { method: "POST", body });
  await request("/auth/login", { method: "POST", body, status: 401 });
  return token;
}

module.exports = async function checkWorkspace(contract, seller, buyer, waitForStatus) {
  const path = "/deals/2/messages";
  await request(path, { status: 401 });
  const token = await login(seller);
  const reader = await login(buyer);
  const arbiter = await login(contract.runner);
  const outsider = await login(await seller.provider.getSigner(3));
  await request("/me", { method: "PUT", token, body: { name: "Кирилл" } });
  assert.equal((await request("/me", { token })).name, "Кирилл");
  const post = { method: "POST", body: { body: "Товар отправлен" } };
  await request(path, { ...post, token: outsider, status: 403 });
  const { id } = await request(path, { ...post, token, status: 201 });
  const [message] = await request(path, { token: reader });
  assert.equal(message.name, "Кирилл");
  assert.equal(message.author, seller.address);
  assert.deepEqual(await request(path + "?after=" + id, { token: reader }), []);
  await request(path, { token: arbiter, status: 403 });
  await (await contract.connect(buyer).dispute(2)).wait();
  await waitForStatus(2, "Disputed");
  assert.equal((await request(path, { token: arbiter })).length, 1);
  await request(path, { ...post, token: arbiter, status: 201 });
  await (await contract.resolve(2, false)).wait();
  await request(path, { token: arbiter, status: 403 });
  await request(path, { ...post, token: arbiter, status: 403 });
  await waitForStatus(2, "Refunded");
  await request(path, { token: arbiter, status: 403 });
  assert.equal((await request("/me/summary", { token })).receivedWei, "123");
  assert.equal((await request("/me/summary", { token: reader })).refundedWei, "123");
  await request("/auth/logout", { method: "POST", token, status: 204 });
  await request("/me", { token, status: 401 });
  console.log("OK: wallet login, replay rejection, profiles, private chat, arbitration, logout");
};
