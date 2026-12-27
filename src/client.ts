import {
  BrowserProvider,
  Interface,
  Contract,
  JsonRpcProvider,
  ZeroAddress,
  formatEther,
  getAddress,
  parseEther,
  type Eip1193Provider,
  type JsonRpcSigner,
  type ContractTransactionResponse,
} from "ethers";
import artifact from "../artifacts/contracts/SafeDeal.sol/SafeDeal.json";

export type Deal = {
  id: number;
  title: string;
  seller: string;
  buyer: string;
  status: string;
  amountWei: string;
  history: { status: string; actor: string; block: number; transaction: string }[];
};
export type Message = { id: number; author: string; name: string; body: string; sent: number };
export type Summary = {
  total: number;
  byStatus: Record<string, number>;
  lockedWei: string;
  receivedWei: string;
  refundedWei: string;
};
export type State = {
  address: string;
  arbiter: string;
  contract: string;
  balance: string;
  name: string;
  deals: Deal[];
  summary: Summary;
  demo: boolean;
  accounts: string[];
};

type Session = Pick<State, "arbiter" | "contract" | "demo" | "accounts"> & {
  signer: JsonRpcSigner;
  token: string;
};
let current: Session | undefined;
const localPort = location.port === "18080" ? "18545" : "8545";
const rpc = new JsonRpcProvider("http://127.0.0.1:" + localPort, 31337, { cacheTimeout: -1 });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export function eth(wei: string) {
  return formatEther(wei).replace(/\.0$/, "");
}

async function api<T>(
  path: string,
  token = "",
  body?: unknown,
  method = body ? "POST" : "GET",
): Promise<T> {
  const res = await fetch("/api" + path, {
    method,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
  }).catch(() => {
    throw Error("Нет связи с сервером SafeDeal");
  });
  if (!res.ok) {
    const errors: Record<number, string> = {
      400: "Проверьте введённые данные",
      401: "Подключите кошелёк повторно",
      403: "Нет доступа к переписке",
      404: "Сделка не найдена",
      503: "Идёт синхронизация сети",
    };
    throw Error(errors[res.status] ?? "Сервер не смог выполнить запрос");
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

function session() {
  if (!current) throw Error("Сначала подключите кошелёк");
  return current;
}
async function state(s: Session): Promise<State> {
  const { signer, arbiter, contract, accounts, demo, token } = s;
  const [profile, summary, deals, balance] = await Promise.all([
    api<{ name: string }>("/me", token),
    api<Summary>("/me/summary", token),
    api<Deal[]>("/deals"),
    rpc.getBalance(signer.address),
  ]);
  return {
    address: signer.address,
    arbiter,
    contract,
    accounts,
    demo,
    summary,
    deals,
    name: profile.name,
    balance: eth(balance.toString()),
  };
}
export async function connect(account: number | "wallet" = 1): Promise<State> {
  const config = await api<{ contract: string; arbiter: string; chainId: number }>("/config");
  const signers = await rpc.listAccounts();
  const accounts = signers.slice(0, 3).map((a) => a.address);
  let signer: JsonRpcSigner;
  if (account === "wallet") {
    const provider = (window as Window & { ethereum?: Eip1193Provider }).ethereum;
    if (!provider) throw Error("Установите MetaMask и подключите локальную сеть Hardhat");
    await provider.request({ method: "eth_requestAccounts" }).catch(() => {
      throw Error("Нет доступа к аккаунту MetaMask. Разблокируйте кошелёк и разрешите подключение.");
    });
    if (Number(await provider.request({ method: "eth_chainId" })) !== 31337) {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x7a69" }],
      }).catch(() => { throw Error("Подключите в MetaMask сеть http://127.0.0.1:8545 с ID 31337"); });
    }
    const wallet = new BrowserProvider(provider);
    if (Number((await wallet.getNetwork()).chainId) !== config.chainId)
      throw Error("В MetaMask выбрана другая сеть");
    // A restarted local chain may reuse cached block numbers, but not block hashes.
    const local = await rpc.getBlock(1);
    const remote = local?.hash && await wallet.getBlock(local.hash);
    if (!remote || remote.hash !== local?.hash)
      throw Error("Блок развёртывания SafeDeal не найден. Проверьте RPC в MetaMask.");
    signer = await wallet.getSigner();
  } else {
    signer = signers[account];
  }
  const challenge = await api<{ message: string; nonce: string }>("/auth/challenge", "", {
    address: signer.address,
  });
  const signature = await signer.signMessage(challenge.message).catch(() => {
    throw Error("Подпись сообщения не получена");
  });
  const { token } = await api<{ token: string }>("/auth/login", "", {
    nonce: challenge.nonce,
    signature,
  });
  const next = { ...config, token, signer, accounts, demo: account !== "wallet" };
  const result = await state(next);
  const old = current;
  current = next;
  if (old) void api("/auth/logout", old.token, {}).catch(() => {});
  return result;
}
export async function refresh() {
  const s = session();
  const data = await state(s);
  return current === s ? data : state(session());
}
export const rename = (name: string) => api<void>("/me", session().token, { name }, "PUT");
export const post = (id: number, body: string) =>
  api<void>("/deals/" + id + "/messages", session().token, { body });
export async function messages(id: number) {
  const s = session();
  const list: Message[] = [];
  for (;;) {
    const page = await api<Message[]>(
      "/deals/" + id + "/messages?after=" + (list.at(-1)?.id ?? 0),
      s.token,
    );
    if (s !== current) return [];
    list.push(...page);
    if (page.length < 50) return list;
  }
}

async function transact(send: (contract: Contract) => Promise<ContractTransactionResponse>) {
  const s = session();
  let receipt;
  try {
    if (!s.demo) {
      const wallet = s.signer.provider;
      if (
        BigInt(await wallet.send("eth_chainId", [])) !== 31337n ||
        getAddress((await wallet.send("eth_accounts", []))[0]) !== s.signer.address
      )
        throw Error();
    }
    const tx = await send(new Contract(s.contract, artifact.abi, s.signer));
    receipt = await tx.wait(1, 60000);
    if (!receipt) throw Error();
  } catch (e) {
    if ((e as { code?: string }).code === "ACTION_REJECTED") throw Error("Подпись транзакции отменена");
    throw Error("Не удалось подтвердить транзакцию. Проверьте сеть, адрес, баланс и статус сделки.");
  }
  for (let i = 0; i < 40; i++) {
    const health = await api<{ nextBlock: number }>("/health").catch(() => null);
    if (health && health.nextBlock > receipt.blockNumber) return receipt;
    await pause(250);
  }
  throw Error("Транзакция подтверждена. Дождитесь обновления данных.");
}
export async function create(buyer: string, priceETH: string, title: string) {
  let address: string, amount: bigint;
  try {
    address = getAddress(buyer.trim());
    amount = parseEther(priceETH.trim().replace(",", "."));
    if (amount <= 0n || !title.trim() || address === ZeroAddress) throw Error();
  } catch {
    throw Error("Укажите название, адрес покупателя и положительную сумму в ETH");
  }
  if ([session().arbiter, session().signer.address].includes(address))
    throw Error("Покупатель должен отличаться от продавца и арбитра");
  const receipt = await transact((c) => c.create(address, amount, title.trim()));
  const iface = new Interface(artifact.abi);
  for (const log of receipt.logs) {
    const event = iface.parseLog({ topics: [...log.topics], data: log.data });
    if (event?.name === "Opened") return Number(event.args.id);
  }
  throw Error("Сделка создана, но её номер не получен. Обновите список.");
}
export async function act(
  action: "fund" | "cancel" | "ship" | "confirm" | "dispute" | "resolve",
  deal: Deal,
  paySeller = false,
) {
  await transact((c) => {
    if (action === "fund") return c.fund(deal.id, { value: BigInt(deal.amountWei) });
    if (action === "resolve") return c.resolve(deal.id, paySeller);
    return c[action](deal.id);
  });
}
