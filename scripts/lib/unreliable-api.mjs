/**
 * Stands between the app and the local stack, so that a browser test can make
 * the database slow or unreachable and see what people are told. Only for one
 * browser that is signed in, so tests that run beside it are left alone.
 *
 * PUT /__trouble with { session, items: [{ path, delayMs, fail }] } sets what
 * happens to that session's requests; no items ends it.
 */

import { createServer, request } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

export function startUnreliableApi(target, port) {
  const trouble = new Map();

  const server = createServer(async (incoming, outgoing) => {
    if (incoming.url === "/__trouble") {
      const { session, items } = JSON.parse(await readAll(incoming));
      trouble.set(session, items);
      outgoing.writeHead(204).end();
      return;
    }

    const items = trouble.get(sessionIn(incoming.headers.authorization)) ?? [];
    const found = items.find(({ path }) => incoming.url.includes(path));
    if (found?.delayMs) await wait(found.delayMs);
    if (found?.fail) {
      incoming.resume();
      outgoing
        .writeHead(503, { "content-type": "application/json" })
        .end(JSON.stringify({ code: "TEST", message: "The database is unreachable (test)" }));
      return;
    }

    const { hostname, port: targetPort } = new URL(target);
    const forwarded = request(
      {
        hostname,
        port: targetPort,
        path: incoming.url,
        method: incoming.method,
        headers: incoming.headers,
      },
      (answer) => {
        outgoing.writeHead(answer.statusCode, answer.headers);
        answer.pipe(outgoing);
      }
    );
    forwarded.on("error", () => outgoing.destroy());
    incoming.pipe(forwarded);
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(`http://127.0.0.1:${port}`));
  });
}

/** Which sign-in an access token belongs to. It isn't checked; nothing here depends on it. */
export function sessionIn(authorization = "") {
  const [, payload] = authorization.replace("Bearer ", "").split(".");
  if (!payload) return null;
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).session_id ?? null;
}

async function readAll(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}
