/**
 * A stand-in for the Supabase client that answers per table in PostgREST's
 * shape and records every call, so a test can see what was actually sent.
 * An array answers successive statements against the same table in order.
 */

export type Answer = { data: unknown; error: unknown; count?: number | null };
export type Call = { table: string; method: string; args: unknown[] };

const NOTHING: Answer = { data: null, error: null };

/** Rows as a list query returns them, with their count. */
export function rows(data: unknown[]): Answer {
  return { data, error: null, count: data.length };
}

export function recordingClient(answers: Record<string, Answer | Answer[]>) {
  const calls: Call[] = [];
  const queues = new Map<string, Answer[]>();

  function answerFor(name: string): Answer {
    const entry = answers[name];
    if (!Array.isArray(entry)) return entry ?? NOTHING;
    const queue = queues.get(name) ?? [...entry];
    queues.set(name, queue);
    return queue.shift() ?? NOTHING;
  }

  function statement(table: string) {
    const answer = Promise.resolve(answerFor(table));
    const chain: object = new Proxy(
      {},
      {
        get(_, method: string) {
          if (method === "then") return answer.then.bind(answer);
          return (...args: unknown[]) => {
            calls.push({ table, method, args });
            return method === "maybeSingle" || method === "single" ? answer : chain;
          };
        },
      }
    );
    return chain;
  }

  const client = {
    from: statement,
    rpc: (name: string, args: unknown) => {
      calls.push({ table: name, method: "rpc", args: [args] });
      return Promise.resolve(answerFor(name));
    },
  };

  /** What was written to a table, in order. */
  const written = (table: string, method: "insert" | "update") =>
    calls
      .filter((call) => call.table === table && call.method === method)
      .map(({ args }) => args[0] as Record<string, unknown>);

  return { client: client as never, calls, written };
}
