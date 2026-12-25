import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { exchangesPath, type Exchange } from "@shared/glitzExchanges";
import { createBoardArchive } from "./boardArchive";
import { registerGlitzExchanges } from "./glitzExchanges";
import { pickupPending } from "./pickupReservation";
process.env.DATABASE_PATH = ":memory:";
const { sqlite, storage } = await import("./storage");

for (const board of ["giftz", "sellz"] as const)
  test(
    board + " pickup needs agreement, protects each buyer, cancels privately and archives only on receipt",
    async (t) => {
      const app = express();
      app.use(express.json());
      const archive = createBoardArchive(sqlite);
      const now = Date.now();
      registerGlitzExchanges(
        app,
        sqlite,
        (req, res, next) => {
          const userId = Number(req.get("test-user"));
          if (!userId) return res.sendStatus(401);
          Object.assign(req, { session: { userId } });
          next();
        },
        storage,
        archive,
        () => now,
      );
      const user = (tag: string) =>
        storage.createUser({
          username: tag + board,
          email: tag + board + "@example.invalid",
          passwordHash: "fixture",
        }).id;
      const owner = user("owner"),
        buyer = user("buyer"),
        other = user("other"),
        stranger = user("stranger");
      const gift = board === "giftz",
        contextType = gift ? "GIFTING" : "SELLZ";
      const fields = {
        title: "Brass lamp",
        userId: owner,
        description: "Sample",
        category: "Home",
        neighborhood: "Portland",
        pickupPreference: "Public meetup",
      };
      const post = gift
        ? storage.createGiftingPost(fields)
        : storage.createSellzPost({ ...fields, condition: "Good", priceCents: 4500 });
      const postId = post.id;
      const read = () => (gift ? storage.getGiftingPost(postId) : storage.getSellzPost(postId));
      const contact = (userId: number) => {
        const data = { userId, postId, note: "Interested" };
        const item = gift ? storage.addGiftingInterest(data) : storage.addSellzInterest(data);
        const msg = storage.sendMessage(userId, owner, "Brass lamp", "Interested", {
          contextType,
          contextId: postId,
        });
        return { id: item.id, thread: msg.threadId };
      };
      const one = contact(buyer),
        two = contact(other);
      const server = app.listen(0, "127.0.0.1");
      await new Promise<void>((resolve) => server.once("listening", resolve));
      t.after(() => {
        server.close();
      });
      const address = server.address();
      if (!address || typeof address === "string") throw Error("Missing test server");
      const origin = "http://127.0.0.1:" + address.port;
      async function request(id: number, body?: unknown, expected = 200, site = origin) {
        const res = await fetch(origin + exchangesPath, {
          method: body ? "POST" : "GET",
          body: body ? JSON.stringify(body) : undefined,
          headers: { "test-user": String(id), origin: site, "content-type": "application/json" },
        });
        const content = await res.text();
        assert.equal(res.status, expected, id + " " + content);
        if (expected !== 200) return [];
        assert.match(res.headers.get("cache-control") || "", /no-store/);
        return JSON.parse(content) as Exchange[];
      }
      assert.deepEqual(await request(stranger), []);
      await request(0, undefined, 401);
      const point = "Library Plaza beside the clock";
      const offer = { action: "suggest", board, interestId: one.id, revision: null, point, at: now + 3600000 };
      await request(owner, offer, 403, "https://other.invalid");
      await request(buyer, offer, 403);
      await request(stranger, offer, 404);
      await request(owner, { ...offer, at: now - 1 }, 400);
      await request(owner, offer);
      const proposed = (await request(buyer))[0];
      assert.equal(proposed.state, "suggested");
      assert.equal(proposed.threadId, one.thread);
      assert.equal(proposed.point, point);
      assert.equal(proposed.priceCents, gift ? null : 4500);
      assert.equal((await request(other))[0].point, null);
      assert.equal(JSON.stringify(read()).includes(point), false);
      assert.equal(read().status, gift ? "OPEN" : "ACTIVE");
      const confirm = { board, interestId: one.id, action: "confirm", revision: proposed.revision };
      await request(owner, confirm, 403);
      await request(other, confirm, 404);
      await request(buyer, { ...confirm, action: "change" });
      await request(buyer, confirm, 409);
      const altered = (await request(owner)).find((item) => item.interestId === one.id)!;
      assert.equal(altered.point, null);
      await request(owner, { ...offer, revision: altered.revision });
      await request(owner, { ...offer, interestId: two.id, point: "Different point" });
      const rival = (await request(other))[0];
      await request(buyer, { ...confirm, revision: (await request(buyer))[0].revision });
      assert.equal(pickupPending(sqlite, contextType, one.id), false);
      assert.equal(read().status, gift ? "PICKUP_PENDING" : "RESERVED");
      assert.equal((await request(buyer))[0].state, "confirmed");
      assert.deepEqual(await request(other), []);
      await request(other, { ...confirm, interestId: two.id, revision: rival.revision }, 404);
      const cancel = {
        board,
        interestId: one.id,
        action: "cancel",
        revision: (await request(buyer))[0].revision,
      };
      await request(buyer, cancel);
      assert.equal(read().status, gift ? "REOPENED" : "ACTIVE");
      assert.deepEqual(await request(buyer), []);
      assert.equal((await request(other))[0].point, null);
      await request(owner, { ...offer, point: "Other library", interestId: two.id });
      await request(other, { ...confirm, interestId: two.id, revision: (await request(other))[0].revision });
      const done = {
        action: "received",
        board,
        interestId: two.id,
        revision: (await request(other))[0].revision,
      };
      await request(owner, done, 403);
      await request(other, done);
      assert.equal(archive.isArchived(board, postId), true);
      assert.deepEqual(await request(owner), []);
      assert.deepEqual(await request(other), []);
      assert.deepEqual(
        sqlite.prepare("SELECT * FROM glitz_exchanges WHERE board=? AND post_id=?").all(board, postId),
        [],
      );
      const messages = sqlite
        .prepare("SELECT body,thread_id FROM messages WHERE context_type=? AND context_id=?")
        .all(contextType, postId) as { body: string; thread_id: string }[];
      assert.ok(
        messages.every(
          (m) => !m.body.includes("Library Plaza") && [one.thread, two.thread].includes(m.thread_id),
        ),
      );
    },
  );
