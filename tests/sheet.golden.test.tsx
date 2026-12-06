// @vitest-environment happy-dom
// Pins what the quote sheet draws, row by row, through the steps a person takes: the newest reply, picking, sentences,
// the steps of a turn, an older turn, and editing. Only the host is faked; a restructure of the rows must not move it.
import { darkTheme, lightTheme } from "@nikuscs/paseo-test-utils/themes";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { host, resetHost } from "./host";

vi.mock("react-native", async () => (await import("./host")).reactNative());
vi.mock("@getpaseo/plugin/client", async () => (await import("./host")).client);
vi.mock("@getpaseo/plugin/client/ui", async () => (await import("./host")).ui);

const { QuoteSheet } = await import("../client/quote-sheet");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let seq = 0;
const user = (text: string) => ({ timestamp: "2026-12-06T10:00:00.000Z", seqStart: ++seq, item: { type: "user_message", text, messageId: `u${seq}` } });
const agent = (text: string) => ({ timestamp: "2026-12-06T10:00:30.000Z", seqStart: ++seq, item: { type: "assistant_message", text, messageId: `a${seq}` } });

const entries = [
  user("How do I rename a branch?"),
  agent("Let me check the **current** branch first."),
  agent("Run `git branch -m new-name`. That renames it locally! Push it with the new name afterwards."),
  user("And the remote one?\nIt is called origin."),
  agent("Checking the remote."),
  agent("Looking at [the docs](https://git.example/docs) first."),
  agent(
    [
      "# Renaming",
      "",
      "You can do this in three steps. First, rename it locally, e.g. with `git branch -m`. Then push the new name. Finally delete the old one.",
      "",
      "- **Rename** the branch",
      "- [x] Push it",
      "  - nested ~~old~~ detail",
      "- [ ] Delete the old one",
      "",
      "```sh",
      "git branch -m old new",
      "git push origin -u new",
      "```",
      "",
      "| step | command |",
      "| --- | --- |",
      "| 1 | `git branch -m` |",
    ].join("\n"),
  ),
];

function setUp(options: { entries?: unknown[]; hasOlder?: boolean; fail?: string } = {}) {
  let calls = 0;
  host.paseo = {
    agents: {
      ref: () => ({
        timeline: {
          refetch: async () => {
            calls += 1;
            if (options.fail) throw new Error(options.fail);
            return { entries: calls === 1 ? (options.entries ?? entries) : [user("Older"), agent("An older answer. With two sentences.")], startCursor: { epoch: "1", seq: 1 }, hasOlder: options.hasOlder ?? true, error: null };
          },
        },
      }),
    },
  } as never;
}

function view(scheme: "dark" | "light", compact: boolean) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const props = { context: "agent", agentId: "main", workspaceId: "ws", theme: scheme === "dark" ? darkTheme : lightTheme, layout: { compact, platform: "ios" }, close() {} };
  return {
    async mount() {
      await act(async () => {
        root.render(createElement(QuoteSheet, props as never));
      });
    },
    html: () => container.innerHTML.replace(/></g, ">\n<"),
    async press(match: (element: Element) => boolean, nth = 0) {
      const targets = [...container.querySelectorAll("rn-pressable")].filter(match);
      if (!targets[nth]) throw new Error(`no pressable ${nth} in ${container.innerHTML.slice(0, 600)}`);
      await act(async () => {
        targets[nth]!.dispatchEvent(new Event("click"));
      });
    },
    byLabel: (label: string) => (element: Element) => element.getAttribute("accessibilitylabel") === label,
    rows: () => (element: Element) => element.getAttribute("accessibilityrole") === "checkbox",
    radio: (name: string) => (element: Element) => element.getAttribute("accessibilityrole") === "radio" && element.textContent === name,
    unmount: () => act(() => root.unmount()),
  };
}

afterEach(() => {
  document.body.innerHTML = "";
  resetHost();
});

describe("golden markup of the quote sheet", () => {
  it.each([
    ["dark regular", "dark", false],
    ["light compact", "light", true],
  ] as const)("steps of a session, %s", async (name, scheme, compact) => {
    setUp();
    const sheet = view(scheme, compact);
    const stages: string[] = [];
    const stage = (label: string) => stages.push(`<!-- ${label} -->\n${sheet.html()}`);
    await sheet.mount();
    stage("newest reply, paragraphs");
    await sheet.press(sheet.rows(), 0);
    await sheet.press(sheet.rows(), 3);
    stage("two rows picked");
    await sheet.press(sheet.radio("Sentences"));
    stage("sentences, picks carried over");
    await sheet.press(sheet.rows(), 2);
    stage("a sentence toggled");
    await sheet.press((element) => element.textContent?.startsWith("▸ Show") === true);
    stage("steps open");
    await sheet.press(sheet.byLabel("Select all"));
    stage("whole turn selected");
    await sheet.press(sheet.byLabel("‹ Older"));
    stage("one turn back");
    await sheet.press(sheet.byLabel("Edit"));
    stage("editing");
    await sheet.unmount();
    await expect(`${stages.join("\n\n")}\n`).toMatchFileSnapshot(`./golden/sheet-${name.replace(" ", "-")}.html`);
  });

  it("an empty agent, a failed load and a first load", async () => {
    const stages: string[] = [];
    const states: [string, Parameters<typeof setUp>[0]][] = [
      ["empty", { entries: [] }],
      ["failed", { fail: "boom" }],
    ];
    for (const [label, options] of states) {
      setUp(options);
      const sheet = view("dark", false);
      await sheet.mount();
      stages.push(`<!-- ${label} -->\n${sheet.html()}`);
      await sheet.unmount();
    }
    await expect(`${stages.join("\n\n")}\n`).toMatchFileSnapshot("./golden/sheet-states.html");
  });
});
