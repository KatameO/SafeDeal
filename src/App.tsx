import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  connect,
  refresh,
  act,
  post,
  messages,
  rename,
  eth,
  create,
  type Deal,
  type State,
  type Message,
} from "./client";
import "@fontsource-variable/inter";
import "./style.css";
import {
  LayoutDashboard,
  ArrowLeftRight,
  Plus,
  Scale,
  UserRound,
  Wallet,
  ChevronRight,
  ArrowUpRight,
  LockKeyhole,
  CircleCheck,
  Layers3,
  Search,
  ShieldCheck,
  ArrowLeft,
  ChevronDown,
  Copy,
  Check,
  Box,
  Eye,
  EyeOff,
} from "lucide-react";
import { Button } from "./components/ui/button";
function Brand() {
  return (
    <div className="brand">
      <i>
        <ShieldCheck size={23} />
      </i>
      SafeDeal
    </div>
  );
}
function CopyAddress({ value }: { value: string }) {
  const [copied, set] = useState(false);
  return (
    <button
      className="copy"
      title={value}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        set(true);
        setTimeout(() => set(false), 1800);
      }}
    >
      {short(value)}
      {copied ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
}
function Waves() {
  return (
    <svg viewBox="0 0 640 195" preserveAspectRatio="none" aria-hidden="true" className="waves">
      {Array.from({ length: 42 }, (_, i) => (
        <path
          key={i}
          d={`M150 225 C 340 ${230 - i * 3} ${370 + i * 2} ${-100 + i * 9} 680 ${70 - i * 3}`}
          stroke="white"
          opacity={0.12 + i * 0.006}
          fill="none"
          strokeWidth="0.8"
        />
      ))}
    </svg>
  );
}

const labels: Record<string, string> = {
  Created: "Ожидает оплаты",
  Funded: "Оплачено",
  Shipped: "Отправлено",
  Disputed: "Спор",
  Refunded: "Возврат",
  Completed: "Завершено",
  Cancelled: "Отменено",
};
const roles = ["Арбитр", "Продавец", "Покупатель"];
const short = (v: string) => v.slice(0, 6) + "…" + v.slice(-4);
const money = (wei: string) => eth(wei) + " ETH";
const errorText = (err: unknown) => (err instanceof Error ? err.message : "Ошибка подключения");
function Address({ value }: { value: string }) {
  return (
    <details>
      <summary title={value}>{short(value)}</summary>
      <code>{value}</code>
    </details>
  );
}
type Run = (job: () => Promise<void>, note: string) => Promise<void>;
function Thread({ id, run, busy }: { id: number; run: Run; busy: boolean }) {
  const [list, set] = useState<Message[]>([]),
    [err, fail] = useState(""),
    [body, type] = useState("");
  const [revision, reload] = useState(0);
  useEffect(() => {
    let live = true;
    async function read() {
      try {
        const data = await messages(id);
        if (live) {
          set(data);
          fail("");
        }
      } catch (e) {
        if (live) fail(errorText(e));
      }
    }
    read();
    const timer = setInterval(read, 4000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [id, revision]);
  return (
    <article>
      <h2>Чат сделки</h2>
      <p>Во время спора переписка доступна арбитру.</p>
      <div className="messages">
        {err ||
          (!list.length
            ? "Сообщений пока нет"
            : list.map((m) => (
                <div key={m.id}>
                  <small title={m.author}>
                    {m.name} {short(m.author)} · {new Date(m.sent * 1000).toLocaleString("ru")}
                  </small>
                  <div>{m.body}</div>
                </div>
              )))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await post(id, body);
            type("");
            reload((v) => v + 1);
          }, "Сообщение отправлено");
        }}
      >
        <textarea
          aria-label="Сообщение"
          maxLength={2000}
          placeholder="Сообщение"
          value={body}
          onChange={(e) => type(e.target.value)}
        />
        <button disabled={busy || !body.trim()}>Отправить</button>
      </form>
    </article>
  );
}

type Props = { s: State; run: Run; busy: boolean };
function Detail({ s, d, run, busy }: Props & { d: Deal }) {
  const seller = d.seller === s.address,
    buyer = d.buyer === s.address,
    judge = s.arbiter === s.address && d.status === "Disputed";
  const hints: Record<string, string> = {
    Created: buyer ? "Для начала сделки внесите сумму в контракт." : "Ожидается оплата покупателем.",
    Funded: seller
      ? "Средства в контракте. Подтвердите отправку после передачи товара."
      : "Средства в контракте. Ожидается отправка.",
    Shipped: buyer
      ? "После подтверждения получения контракт переведёт деньги продавцу."
      : "Покупатель должен подтвердить получение.",
    Disputed: judge
      ? "Изучите переписку и выберите получателя средств."
      : "Средства заблокированы до решения арбитра.",
    Completed: "Средства перечислены продавцу.",
    Refunded: "Депозит возвращён покупателю.",
    Cancelled: "Сделка отменена до оплаты.",
  };
  const action = (title: string, method: Parameters<typeof act>[0], payment?: boolean) => (
    <button
      className={method === "dispute" || method === "cancel" ? "secondary" : ""}
      disabled={busy}
      onClick={() => run(() => act(method, d, payment), "Транзакция подтверждена")}
    >
      {title}
    </button>
  );
  return (
    <>
      <div className="heading">
        <h1>{d.title}</h1>
        <span className={d.status + " tag"}>{labels[d.status]}</span>
      </div>
      <div className="columns">
        <article>
          <small>Сделка №{d.id}</small>
          <h2>{money(d.amountWei)}</h2>
          <div className="pair">
            Продавец
            <Address value={d.seller} />
          </div>
          <div className="pair">
            Покупатель
            <Address value={d.buyer} />
          </div>
          <div className="pair">
            Арбитр
            <Address value={s.arbiter} />
          </div>
          <p className="hint">{hints[d.status]}</p>
          <div className="actions">
            {d.status === "Created" && seller && action("Отменить сделку", "cancel")}
            {d.status === "Created" && buyer && action("Оплатить", "fund")}
            {d.status === "Funded" && seller && action("Подтвердить отправку", "ship")}
            {d.status === "Shipped" && buyer && action("Подтвердить получение", "confirm")}
            {["Funded", "Shipped"].includes(d.status) &&
              (buyer || seller) &&
              action("Открыть спор", "dispute")}
            {judge && (
              <>
                {action("Вернуть покупателю", "resolve", false)}
                {action("Выплатить продавцу", "resolve", true)}
              </>
            )}
          </div>
        </article>
        <article>
          <h2>История сделки</h2>
          {d.history.map((item, i) => (
            <div className="event" key={i}>
              <b>{labels[item.status]}</b> · {short(item.actor)}
              <small>Блок №{item.block} · Транзакция</small>
              <Address value={item.transaction} />
            </div>
          ))}
        </article>
        {(seller || buyer || judge) && <Thread key={d.id + s.address} id={d.id} run={run} busy={busy} />}
      </div>
    </>
  );
}

function NewDeal({ s, busy, run, open }: Props & { open: (id: number) => void }) {
  const buyers = s.accounts.filter((a) => a !== s.address && a !== s.arbiter);
  return (
    <article className="compact">
      <h1>Новая сделка</h1>
      <p>Вы выступаете продавцом. Название, сумма и адреса будут видны в блокчейне.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          const get = (k: string) => String(fields.get(k)).trim();
          run(async () => {
            if (!get("title")) throw Error("Введите название");
            const id = await create(get("buyer"), get("price"), get("title"));
            open(id);
          }, "Сделка создана");
        }}
      >
        <label>
          Название
          <input name="title" placeholder="Например, ноутбук" required maxLength={120} />
        </label>
        <label>
          Сумма в ETH
          <input name="price" placeholder="0.1" inputMode="decimal" required />
        </label>
        <label>
          Адрес покупателя
          <input
            name="buyer"
            defaultValue={s.demo ? buyers[0] : ""}
            placeholder="0x…"
            required
            list="buyers"
          />
        </label>
        <datalist id="buyers">
          {buyers.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
        <button disabled={busy}>Создать сделку</button>
      </form>
    </article>
  );
}

const views = {
  all: ["Все сделки", "Последние сделки", "В ваших сделках"],
  buyer: ["Мои покупки", "Последние покупки", "В ваших покупках"],
  seller: ["Мои продажи", "Последние продажи", "В ваших продажах"],
};
type View = keyof typeof views;
function total(items: Deal[]) {
  return eth(items.reduce((sum, d) => sum + BigInt(d.amountWei), 0n).toString());
}

function App() {
  const [view, setView] = useState<View>("all");
  const [s, set] = useState<State>(),
    [busy, lock] = useState(false),
    [note, notify] = useState(""),
    [error, fail] = useState("");
  const [page, go] = useState<"new" | "me" | "mine" | "disputes" | number>(0),
    [filter, select] = useState(""),
    [query, search] = useState(""),
    [hidden, hide] = useState(false);
  const generation = useRef(0);
  async function switchTo(id: number | "wallet" = 1) {
    const n = ++generation.current;
    lock(true);
    fail("");
    notify("");
    try {
      const data = await connect(id);
      if (n === generation.current) {
        set(data);
        setView("all");
        search("");
        select("");
        if (page === "new" || page === "mine" || page === "disputes") go(0);
      }
    } catch (e) {
      fail(errorText(e));
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    switchTo();
  }, []);
  useEffect(() => {
    if (!s || busy) return;
    const n = generation.current;
    const timer = setInterval(async () => {
      try {
        const data = await refresh();
        if (n === generation.current) set(data);
      } catch (e) {
        if (n === generation.current) fail(errorText(e));
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [busy, s?.address]);
  useEffect(() => {
    const timer = setTimeout(() => notify(""), 3400);
    return () => clearTimeout(timer);
  }, [note]);
  const run: Run = async (job, message) => {
    generation.current++;
    lock(true);
    fail("");
    notify("");
    try {
      await job();
      notify(message);
      set(await refresh());
    } catch (e) {
      fail(errorText(e));
    } finally {
      lock(false);
    }
  };
  if (!s)
    return (
      <main className="loading">
        <Brand />
        <p>{error || "Подключение к локальной сети…"}</p>
        {!busy && (
          <button className="retry" onClick={() => switchTo()}>
            Повторить
          </button>
        )}
      </main>
    );
  const detail = s.deals.find((d) => d.id === page);
  const judge = s.arbiter === s.address;
  const mine = s.deals.filter((d) => d.seller === s.address || d.buyer === s.address);
  const selected = view === "all" ? mine : mine.filter((d) => d[view] === s.address);
  const disputes = (judge ? s.deals : mine).filter((d) => d.status === "Disputed");
  const resolved = judge
    ? s.deals
        .filter(
          (d) =>
            ["Completed", "Refunded"].includes(d.status) &&
            d.history.some((e) => e.status === "Disputed"),
        )
        .sort((a, b) => (b.history.at(-1)?.block ?? 0) - (a.history.at(-1)?.block ?? 0))
    : [];
  const source = page === "disputes" ? disputes : selected;
  const rows = source
    .filter(
      (d) =>
        page === 0 ||
        ((!filter || d.status === filter) &&
          [d.title, d.seller, d.buyer, "#" + d.id]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase())),
    )
    .reverse();
  const locked = selected.filter((d) => ["Funded", "Shipped", "Disputed"].includes(d.status));
  const props = { s, busy, run };
  const role = s.demo ? roles[s.accounts.indexOf(s.address)] : "MetaMask";
  const count = (...statuses: string[]) => selected.filter((d) => statuses.includes(d.status)).length;
  const stats = [
    view === "buyer"
      ? { label: "Ждут оплаты", value: count("Created"), Icon: Wallet }
      : view === "seller"
        ? { label: "Ждут отправки", value: count("Funded"), Icon: Box }
        : { label: "В работе", value: count("Created", "Funded", "Shipped"), Icon: Layers3 },
    view === "buyer"
      ? { label: "Ждут получения", value: count("Shipped"), Icon: Box }
      : {
          label: view === "seller" ? "Завершённые продажи" : "Завершено",
          value: count("Completed"),
          Icon: CircleCheck,
        },
    { label: "В споре", value: count("Disputed"), Icon: Scale },
  ];
  const switcher = (
    <div className="view-switch" role="group" aria-label="Роль в сделках">
      {(Object.keys(views) as View[]).map((key) => (
        <button
          key={key}
          aria-pressed={view === key}
          onClick={() => {
            setView(key);
            search("");
            select("");
          }}
        >
          {views[key][0]}
        </button>
      ))}
    </div>
  );
  function navigate(to: typeof page) {
    go(to);
    search("");
    select("");
    window.scrollTo(0, 0);
  }
  const links = [
    { id: 0, label: judge ? "Панель арбитра" : "Обзор", Icon: LayoutDashboard },
    { id: "mine", label: "Мои сделки", Icon: ArrowLeftRight },
    { id: "disputes", label: "Споры", Icon: Scale },
    { id: "me", label: "Профиль", Icon: UserRound },
  ] as const;
  const table = (items: Deal[], history = false) => (
    <article className="ledger">
      <div className="row caption">
        <span>Сделка</span>
        <span>{judge ? "Покупатель" : "Ваша роль"}</span>
        <span>Сумма</span>
        <span>{history ? "Выплата" : "Статус"}</span>
      </div>
      {!items.length && (
        <div className="empty">
          <Box size={28} />
          <h2>
            {query || filter
              ? "Ничего не найдено"
              : history
                ? "Решений пока нет"
                : judge || page === "disputes"
                  ? "Открытых споров нет"
                  : "Сделок пока нет"}
          </h2>
          <p>
            {query || filter
              ? "Попробуйте другие параметры поиска."
              : judge
                ? history
                  ? "Здесь будут завершённые споры."
                  : "Все обращения рассмотрены."
                : page === "disputes"
                  ? "Здесь появятся сделки, переданные арбитру."
                  : view === "buyer"
                    ? "Передайте свой адрес продавцу."
                    : "Создайте сделку или передайте свой адрес продавцу."}
          </p>
        </div>
      )}
      {items.map((d) => (
        <button key={d.id} className="row" onClick={() => navigate(d.id)}>
          <span className="flex items-center gap-3 min-w-0">
            <span className="rowIcon">
              <Box size={18} />
            </span>
            <span className="min-w-0">
              <b className="block truncate">{d.title}</b>
              <small>№ {String(d.id).padStart(4, "0")}</small>
            </span>
          </span>
          <span className="role">
            {judge
              ? short(d.buyer)
              : s.address === d.seller
                ? "Продавец"
                : s.address === d.buyer
                  ? "Покупатель"
                  : "Арбитр"}
          </span>
          <b className="amount">{money(d.amountWei)}</b>
          <span className={"tag " + d.status}>
            {history ? (d.status === "Refunded" ? "Покупателю" : "Продавцу") : labels[d.status]}
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
    </article>
  );

  return (
    <div className="app">
      <aside>
        <Brand />
        <nav>
          {links
            .filter((link) => link.id !== "mine" || !judge)
            .map(({ id, label, Icon }) => (
              <button key={id} onClick={() => navigate(id)} className={page === id ? "active" : ""}>
                <Icon size={18} />
                {label}
                {id === "disputes" && disputes.length > 0 && <em>{disputes.length}</em>}
              </button>
            ))}
        </nav>
        <div className="asideBottom">
          <a href="/docs/" target="_blank" rel="noreferrer">
            Документация API <ArrowUpRight size={15} />
          </a>
          <div className="network">
            <i />
            Hardhat <small>Локальная сеть</small>
          </div>
        </div>
      </aside>
      <main>
        <header>
          <span className="crumb">
            SafeDeal <ChevronRight size={14} />{" "}
            {detail
              ? "Сделка №" + detail.id
              : page === "new"
                ? "Создание"
                : links.find((l) => l.id === page)?.label}
          </span>
          <div className="account">
            <UserRound size={18} />
            <select
              aria-label="Аккаунт"
              id="account"
              value={s.demo ? s.accounts.indexOf(s.address) : "wallet"}
              disabled={busy}
              onChange={(e) => switchTo(e.target.value === "wallet" ? "wallet" : +e.target.value)}
            >
              {roles.map((name, i) => (
                <option value={i} key={i}>
                  {name} · Демо
                </option>
              ))}
              <option value="wallet">MetaMask</option>
            </select>
            <ChevronDown size={16} />
          </div>
        </header>
        <div className="content">
          {(detail || page === "new") && (
            <button className="back" onClick={() => navigate(0)}>
              <ArrowLeft size={16} />К обзору
            </button>
          )}
          {page === "me" ? (
            <article className="compact" key={s.address}>
              <h1>Профиль</h1>
              <p>
                {role} · {s.demo ? "Тестовый аккаунт Hardhat" : "Подключённый кошелёк"}
              </p>
              <div className="pair">
                Кошелёк
                <CopyAddress value={s.address} />
              </div>
              <div className="pair">
                Контракт
                <CopyAddress value={s.contract} />
              </div>
              <div className="pair">
                Получено<b>{money(s.summary.receivedWei)}</b>
              </div>
              <div className="pair">
                Возвращено<b>{money(s.summary.refundedWei)}</b>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = String(new FormData(e.currentTarget).get("name"));
                  run(() => rename(name), "Имя сохранено");
                }}
              >
                <label>
                  Имя в чате
                  <input name="name" defaultValue={s.name} maxLength={50} required />
                </label>
                <button disabled={busy}>Сохранить</button>
              </form>
              <button
                className="back mt-4"
                disabled={busy}
                onClick={() => switchTo(s.demo ? s.accounts.indexOf(s.address) : "wallet")}
              >
                Войти повторно
              </button>
            </article>
          ) : page === "new" ? (
            <NewDeal {...props} open={navigate} />
          ) : detail ? (
            <Detail {...props} d={detail} />
          ) : (
            <>
              <div className="heading">
                <h1>
                  {page === "disputes"
                    ? "Споры"
                    : page === "mine"
                      ? "Мои сделки"
                      : judge
                        ? "Панель арбитра"
                        : "Обзор"}
                </h1>
                {!judge && (
                  <Button disabled={busy} onClick={() => navigate("new")}>
                    <Plus size={18} />
                    Новая сделка
                  </Button>
                )}
              </div>
              {!judge && (page === 0 || page === "mine") && switcher}
              {page === 0 && judge ? (
                <div className="arbitration">
                  <section className="case-summary">
                    <article>
                      <Scale size={19} />
                      Открытые споры<strong>{disputes.length}</strong>
                    </article>
                    <article>
                      <CircleCheck size={19} />
                      Разрешённые споры<strong>{resolved.length}</strong>
                    </article>
                    <article>
                      <LockKeyhole size={19} />
                      Сумма в спорах<strong>{total(disputes)} ETH</strong>
                    </article>
                  </section>
                  <h2>Требуют решения</h2>
                  {table(disputes)}
                  <h2>История решений</h2>
                  {table(resolved, true)}
                </div>
              ) : page === 0 ? (
                <>
                  <section className="overview">
                    <div className="balance">
                      <Waves />
                      <div className="flex items-center gap-2">
                        <Wallet size={18} />
                        Баланс подключённого кошелька
                        <button aria-label="Скрыть или показать баланс" onClick={() => hide(!hidden)}>
                          {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      <strong title={hidden ? "" : s.balance}>
                        {hidden
                          ? "•••••"
                          : Number(s.balance).toLocaleString("ru-RU", { maximumFractionDigits: 4 })}{" "}
                        <span>ETH</span>
                      </strong>
                      <CopyAddress value={s.address} />
                    </div>
                    <article className="locked">
                      <div className="flex gap-2 items-center">
                        <LockKeyhole size={17} />
                        Средства в смарт-контракте
                      </div>
                      <strong>
                        {total(locked)} <span>ETH</span>
                      </strong>
                      <p>{views[view][2]}</p>
                    </article>
                  </section>
                  <section className="stats">
                    {stats.map(({ label, value, Icon }) => (
                      <div key={label}>
                        <Icon size={19} />
                        <span>{label}</span>
                        <b>{value}</b>
                      </div>
                    ))}
                  </section>
                  <div className="heading recent">
                    <h2>{views[view][1]}</h2>
                    <button onClick={() => navigate("mine")}>
                      Весь список <ArrowUpRight size={16} />
                    </button>
                  </div>
                  {table(rows.slice(0, 5))}
                </>
              ) : (
                <>
                  <div className="tools">
                    <label>
                      <Search size={17} />
                      <input
                        aria-label="Поиск"
                        type="search"
                        placeholder="Название, адрес или номер"
                        value={query}
                        onChange={(e) => search(e.target.value)}
                      />
                    </label>
                    {page === "mine" && (
                      <select
                        aria-label="Статус"
                        value={filter}
                        onChange={(e) => select(e.target.value)}
                      >
                        <option value="">Все статусы</option>
                        {Object.entries(labels).map(([v, name]) => (
                          <option key={v} value={v}>
                            {name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  {table(rows)}
                </>
              )}
            </>
          )}
        </div>
      </main>
      {(busy || note || error) && (
        <div
          className={"notice " + (error ? "error" : "")}
          role="status"
          onClick={() => {
            fail("");
            notify("");
          }}
        >
          {busy ? "Выполняется запрос…" : error || note}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
