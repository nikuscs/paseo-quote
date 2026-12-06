// @vitest-environment happy-dom
import { darkTheme } from "@nikuscs/paseo-test-utils/themes";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { editComposer, host, resetHost } from "./host";

vi.mock("react-native", async () => (await import("./host")).reactNative());
vi.mock("@getpaseo/plugin/client", async () => (await import("./host")).client);
vi.mock("@getpaseo/plugin/client/ui", async () => (await import("./host")).ui);
vi.mock("../client/blocks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../client/blocks")>();
  return { ...actual, displayText: vi.fn(actual.displayText), splitSentences: vi.fn(actual.splitSentences) };
});

const blocks = await import("../client/blocks");
const { QuoteSheet } = await import("../client/quote-sheet");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sentence = "First sentence with **bold** text. Second sentence explains the behaviour. Third one links [here](https://x.y).";
const turns = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, turn) => [
    { timestamp: "2026-12-06T10:00:00.000Z", seqStart: turn * 10 + 1, item: { type: "user_message", text: `Q ${turn}`, messageId: `${prefix}u${turn}` } },
    ...[0, 1].map((step) => ({ timestamp: "2026-12-06T10:00:01.000Z", seqStart: turn * 10 + 2 + step, item: { type: "assistant_message", text: `${sentence}\n\n${sentence}`, messageId: `${prefix}s${turn}${step}` } })),
    { timestamp: "2026-12-06T10:00:02.000Z", seqStart: turn * 10 + 5, item: { type: "assistant_message", text: Array.from({ length: 10 }, () => sentence).join("\n\n"), messageId: `${prefix}f${turn}` } },
  ]).flat();

async function open() {
  let fetches = 0;
  host.paseo = {
    agents: {
      ref: () => ({
        timeline: {
          refetch: async () => {
            fetches += 1;
            return { entries: turns(fetches === 1 ? "a" : "b", 5), startCursor: { epoch: "1", seq: 1 }, hasOlder: fetches === 1, error: null };
          },
        },
      }),
    },
  } as never;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(QuoteSheet, { context: "agent", agentId: "main", workspaceId: "ws", theme: darkTheme, layout: { compact: false }, close() {} } as never));
  });
  const pressables = (role: string, text?: string) =>
    [...container.querySelectorAll("rn-pressable")].filter((element) => element.getAttribute("accessibilityrole") === role && (text === undefined || element.textContent === text));
  const press = (element: Element) =>
    act(async () => {
      element.dispatchEvent(new Event("click"));
    });
  return { pressables, press, unmount: () => act(() => root.unmount()) };
}

afterEach(() => {
  document.body.innerHTML = "";
  resetHost();
  vi.mocked(blocks.displayText).mockClear();
  vi.mocked(blocks.splitSentences).mockClear();
});

describe("quote sheet renders", () => {
  it("formats only the row that changed when one is tapped", async () => {
    const sheet = await open();
    await sheet.press(sheet.pressables("radio", "Sentences")[0]!);
    const rows = sheet.pressables("checkbox");
    expect(rows).toHaveLength(30);
    vi.mocked(blocks.displayText).mockClear();
    for (const row of rows.slice(0, 10)) await sheet.press(row);
    expect(vi.mocked(blocks.displayText)).toHaveBeenCalledTimes(10);
    await sheet.unmount();
  });

  it("does not format any row when the main composer changes", async () => {
    const sheet = await open();
    await sheet.press(sheet.pressables("radio", "Sentences")[0]!);
    vi.mocked(blocks.displayText).mockClear();
    for (let key = 0; key < 10; key++) await act(async () => editComposer(`typing ${key}`));
    expect(vi.mocked(blocks.displayText)).not.toHaveBeenCalled();
    await sheet.unmount();
  });
});
