CREATE TABLE checkpoints (
 network text PRIMARY KEY, next_block bigint NOT NULL DEFAULT 0, last_hash text NOT NULL DEFAULT ''
);
CREATE TABLE deals (
 network text REFERENCES checkpoints, id bigint NOT NULL,
 seller text NOT NULL, buyer text NOT NULL, title text NOT NULL,
 amount numeric(78,0) NOT NULL CHECK(amount>0), status text NOT NULL,
 PRIMARY KEY(network,id)
);
CREATE INDEX seller_deals ON deals(network,seller);
CREATE INDEX buyer_deals ON deals(network,buyer);
CREATE TABLE events (
 network text NOT NULL, deal bigint NOT NULL, block bigint NOT NULL, position bigint NOT NULL,
 tx text NOT NULL, actor text NOT NULL, status text NOT NULL,
 PRIMARY KEY(network,block,position),
 FOREIGN KEY(network,deal) REFERENCES deals
);
CREATE INDEX history ON events(network,deal,block,position);
CREATE TABLE messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 network text NOT NULL, deal bigint NOT NULL, author text NOT NULL,
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 sent bigint NOT NULL DEFAULT floor(extract(epoch from now())),
 FOREIGN KEY(network,deal) REFERENCES deals
);
CREATE INDEX thread ON messages(network,deal,id);
