// @vitest-environment happy-dom
// Pins that the side chat's text follows the host's Interface size (`theme.fontSize`), and stays put without it.
import { darkTheme } from "@nikuscs/paseo-test-utils/themes";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { host, resetHost } from "./host";

vi.mock("react-native", async () => (await import("./host")).reactNative());
vi.mock("@getpaseo/plugin/client", async () => (await import("./host")).client);
vi.mock("@getpaseo/plugin/client/react-native", async () => (await import("./host")).rn);

const { SideChatPanel } = await import("../client/side-chat-panel");
const { codeFont, fontScale } = await import("../client/type");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(theme: unknown) {
  host.paseo = {
    agents: { ref: () => ({ timeline: { refetch: async () => ({ entries: [] }), subscribe: () => () => {} }, send: async () => {} }) },
  } as never;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(SideChatPanel, { agentId: "side", workspaceId: "ws", theme, layout: { compact: false, platform: "web" } } as never));
  });
  const html = container.innerHTML;
  await act(() => root.unmount());
  return html;
}

afterEach(() => {
  document.body.innerHTML = "";
  resetHost();
});

describe("interface size", () => {
  it("keeps the authored sizes on a host without theme.fontSize", async () => {
    const html = await render(darkTheme);
    expect(html).toContain("&quot;fontSize&quot;:13");
  });

  it("scales text by the host's base size over the canonical base of 14", async () => {
    const html = await render({ ...darkTheme, fontSize: { sm: 15, base: 18 } });
    expect(html).toContain("&quot;fontSize&quot;:17"); // 13 * 18 / 14
    expect(html).not.toContain("&quot;fontSize&quot;:13");
    expect(fontScale({ ...darkTheme, fontSize: { sm: 13, base: 15 } } as never)).toBe(15 / 14);
  });
});

describe("code size", () => {
  it("follows Settings → Appearance → Code size, never Interface size", () => {
    expect(codeFont(darkTheme as never)).toEqual({ fontSize: 12, lineHeight: 17 });
    expect(codeFont({ ...darkTheme, fontSize: { sm: 15, base: 18 } } as never)).toEqual({ fontSize: 12, lineHeight: 17 });
    expect(codeFont({ ...darkTheme, fontSize: { sm: 12, base: 14, code: 16 } } as never)).toEqual({ fontSize: 16, lineHeight: 23 });
  });
});
