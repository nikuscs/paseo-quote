// @vitest-environment happy-dom
// Pins what the side chat draws for its turns, header, error and draft box. Only the host is faked.
import { darkTheme, lightTheme } from "@nikuscs/paseo-test-utils/themes";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { host, resetHost } from "./host";

vi.mock("react-native", async () => (await import("./host")).reactNative());
vi.mock("@getpaseo/plugin/client", async () => (await import("./host")).client);
vi.mock("@getpaseo/plugin/client/react-native", async () => (await import("./host")).rn);

const { SideChatPanel } = await import("../client/side-chat-panel");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const timeline = [
  { item: { type: "user_message", text: "> The quoted line\n> and a second one\n\nWhy is this slow?" } },
  { item: { type: "reasoning", text: "thinking" } },
  { item: { type: "assistant_message", text: "Because of the loop.\n\n```ts\nfor (const a of b) {\n  run(a);\n}\n```\n\nMove it out." } },
  { item: { type: "user_message", text: "Thanks" } },
  { item: { type: "assistant_message", text: "Welcome" } },
];

function setUp(options: { send?: () => Promise<void> } = {}) {
  host.paseo = {
    agents: {
      ref: () => ({
        timeline: { refetch: async () => ({ entries: timeline }), subscribe: () => () => {} },
        send: options.send ?? (async () => {}),
      }),
    },
  } as never;
}

function view(scheme: "dark" | "light", compact: boolean, navigation = true) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const props = {
    agentId: "side",
    workspaceId: "ws",
    theme: scheme === "dark" ? darkTheme : lightTheme,
    layout: { compact, platform: "web" },
    navigation: navigation ? { openAgent() {} } : undefined,
  };
  return {
    async mount() {
      await act(async () => {
        root.render(createElement(SideChatPanel, props as never));
      });
    },
    html: () => container.innerHTML.replace(/></g, ">\n<"),
    async type(text: string) {
      await act(async () => {
        (container.querySelector("host-text-input") as unknown as { change(text: string): void }).change(text);
      });
    },
    async send() {
      await act(async () => {
        container.querySelector<HTMLElement>('rn-pressable[accessibilitylabel="Send to the side chat"]')!.dispatchEvent(new Event("click"));
      });
    },
    unmount: () => act(() => root.unmount()),
  };
}

afterEach(() => {
  document.body.innerHTML = "";
  resetHost();
});

describe("golden markup of the side chat", () => {
  it.each([
    ["dark regular", "dark", false],
    ["light compact", "light", true],
  ] as const)("a conversation, %s", async (name, scheme, compact) => {
    setUp({ send: async () => Promise.reject(new Error("offline")) });
    const panel = view(scheme, compact);
    const stages: string[] = [];
    const stage = (label: string) => stages.push(`<!-- ${label} -->\n${panel.html()}`);
    await panel.mount();
    stage("loaded");
    host.agent = { status: "running", title: "Why is this slow?" };
    await panel.unmount();
    const running = view(scheme, compact, false);
    await running.mount();
    stages.push(`<!-- running, no tab link -->\n${running.html()}`);
    await running.type("Is it the second loop?");
    stages.push(`<!-- draft typed -->\n${running.html()}`);
    await running.send();
    stages.push(`<!-- send failed -->\n${running.html()}`);
    await running.unmount();
    await expect(`${stages.join("\n\n")}\n`).toMatchFileSnapshot(`./golden/side-chat-${name.replace(" ", "-")}.html`);
  });
});
