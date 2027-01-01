/**
 * Stands between the app and the local stack, so that a browser test can make
 * the database slow or unreachable and see what people are told. Only for one
 * person, so tests that run beside it are left alone.
 *
 * PUT /__trouble with { who, items: [{ path, delayMs, fail }] } sets what
 * happens to somebody's requests; no items ends it. They are known by their
 * sign-in's session, or by something that only they send, like the secret in
 * the link to their booking.
 */

import { createServer, request } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

export function startUnreliableApi(target, port) {
  const trouble = new Map();

  const server = createServer(async (incoming, outgoing) => {
    const body = await readAll(incoming);
    if (incoming.url === "/__trouble") {
      const { who, items } = JSON.parse(body.toString("utf8"));
      trouble.set(who, items);
      outgoing.writeHead(204).end();
      return;
    }

    const session = sessionIn(incoming.headers.authorization);
    const found = [...trouble]
      .filter(([who]) => who === session || body.includes(who))
      .flatMap(([, items]) => items)
      .find(({ path }) => incoming.url.includes(path));
    if (found?.delayMs) await wait(found.delayMs);
    if (found?.fail) {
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
    forwarded.end(body);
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
  return Buffer.concat(chunks);
}
