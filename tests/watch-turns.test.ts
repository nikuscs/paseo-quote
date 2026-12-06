import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchTurns } from "../client/actions";

type Page = { entries: { item: { type: string; text: string } }[] };

function fakeAgent() {
  const pending: Array<(page: Page) => void> = [];
  let inFlight = 0;
  let peak = 0;
  let listener: ((event: unknown) => void) | null = null;
  const agent = {
    timeline: {
      refetch: () => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        return new Promise<Page>((resolve) => {
          pending.push((page) => {
            inFlight -= 1;
            resolve(page);
          });
        });
      },
      subscribe: (next: (event: unknown) => void) => {
        listener = next;
        return () => {
          listener = null;
        };
      },
    },
  };
  return {
    agent: agent as never,
    refetches: () => pending.length,
    peak: () => peak,
    subscribed: () => listener !== null,
    emit: (event: unknown) => listener?.(event),
    answer: async (index: number, texts: string[]) => {
      pending[index]!({ entries: texts.map((text) => ({ item: { type: "assistant_message", text } })) });
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

const message = { agentId: "a", event: { type: "timeline", item: { type: "assistant_message", text: "x" } } };
const reasoning = { agentId: "a", event: { type: "timeline", item: { type: "reasoning", text: "x" } } };

describe("watchTurns", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("leaves events that cannot change a turn alone", async () => {
    const fake = fakeAgent();
    watchTurns(fake.agent, 200, () => {}, () => {});
    await fake.answer(0, ["one"]);
    for (const event of [reasoning, { agentId: "a", event: { type: "usage_updated" } }]) fake.emit(event);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fake.refetches()).toBe(1);
  });

  it("runs one refetch at a time and ends on the newest answer", async () => {
    const fake = fakeAgent();
    const seen: string[] = [];
    watchTurns(fake.agent, 200, (turns) => seen.push(turns.map((turn) => turn.text).join("|")), () => {});
    await fake.answer(0, ["one"]);
    fake.emit(message);
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.refetches()).toBe(2);
    for (let tick = 0; tick < 10; tick++) {
      fake.emit(message);
      await vi.advanceTimersByTimeAsync(120);
    }
    expect(fake.refetches()).toBe(2);
    await fake.answer(1, ["one", "two"]);
    await vi.advanceTimersByTimeAsync(250);
    expect(fake.refetches()).toBe(3);
    await fake.answer(2, ["one", "two", "three"]);
    expect(fake.peak()).toBe(1);
    expect(seen).toEqual(["one", "one two", "one two three"].map((text) => text.replace(/ /g, "\n\n")));
  });

  it("stops: no timer, no listener, no late result", async () => {
    const fake = fakeAgent();
    const onTurns = vi.fn();
    const stop = watchTurns(fake.agent, 200, onTurns, () => {});
    fake.emit(message);
    stop();
    expect(fake.subscribed()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    await fake.answer(0, ["late"]);
    expect(onTurns).not.toHaveBeenCalled();
  });
});
