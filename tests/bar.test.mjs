import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openPage } from "./bar-harness.mjs";

let bar;
beforeAll(async () => {
  bar = await openPage();
});
afterAll(() => bar.close());

describe("selection bar", () => {
  it("leaves scrolling in unrelated panes alone while the bar is open", async () => {
    await bar.page.evaluate(() => window.addHost());
    await bar.select();
    expect(await bar.page.locator("[data-paseo-quote]").evaluate((host) => host.style.display)).toBe("block");
    await bar.counts();

    for (let tick = 0; tick < 60; tick++) {
      await bar.page.evaluate(() => document.querySelector("#terminal").dispatchEvent(new Event("scroll")));
      await bar.page.clock.runFor(16);
    }
    expect(await bar.counts()).toMatchObject({ copyEvents: 0, qsa: 0, computedStyle: 0, offsetReads: 0, refresh: 0 });
  });

  it("follows a scroll of the chat that holds the selection without reading it again", async () => {
    const top = () => bar.page.locator("[data-paseo-quote]").evaluate((host) => host.getBoundingClientRect().top);
    const before = await top();
    await bar.counts();
    await bar.page.evaluate(() => {
      document.querySelector("#message").style.marginTop = "40px";
      document.querySelector("#chat").dispatchEvent(new Event("scroll"));
    });
    await bar.page.clock.runFor(16);
    expect(await top()).toBeGreaterThan(before);
    expect(await bar.counts()).toMatchObject({ copyEvents: 0, computedStyle: 0, refresh: 0, offsetReads: 1 });
  });

  it("reads the selection as Markdown only when an action needs it", async () => {
    await bar.page.evaluate(() => window.hosts.splice(0).forEach((cleanup) => cleanup()));
    await bar.page.evaluate(() => window.addHost());
    await bar.select();
    expect((await bar.counts()).copyEvents).toBe(0);

    await bar.page.locator("[data-paseo-quote] >> button[data-action=quote]").click();
    expect((await bar.counts()).copyEvents).toBe(1);
    expect(await bar.page.locator("textarea[data-composer-input]").inputValue()).toBe("> **quoted** markdown\n\n");
  });

  it("reads the selection before the reply field takes focus", async () => {
    await bar.page.evaluate(() => (document.querySelector("textarea[data-composer-input]").value = ""));
    await bar.select();
    await bar.counts();
    await bar.page.locator("[data-paseo-quote] >> button[data-action=reply]").click();
    expect((await bar.counts()).copyEvents).toBe(1);
    await bar.page.keyboard.type("thanks");
    await bar.page.locator("[data-paseo-quote] >> button[data-action=add]").click();
    expect(await bar.page.locator("textarea[data-composer-input]").inputValue()).toBe(
      "> **quoted** markdown\n\nthanks",
    );
    expect((await bar.counts()).copyEvents).toBe(0);
  });

  it("sizes its text from Settings → Appearance → Interface size, and follows a change while open", async () => {
    const panel = (property) =>
      bar.page
        .locator("[data-paseo-quote]")
        .evaluate((host, name) => getComputedStyle(host.shadowRoot.querySelector(name === "maxHeight" ? ".quote" : ".panel"))[name], property);
    await bar.page.evaluate(() => window.getSelection().removeAllRanges());
    // The fixture page is about:blank, which has no storage: stand in for the app's saved settings.
    await bar.page.evaluate(() => {
      window.savedSettings = new Map([["@paseo:app-settings", JSON.stringify({ uiBaseFontSize: 18 })]]);
      window.realStorage = Object.getOwnPropertyDescriptor(window, "localStorage");
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        value: { getItem: (key) => window.savedSettings.get(key) ?? null, removeItem: (key) => window.savedSettings.delete(key) },
      });
    });
    try {
      await bar.select();
      expect(parseFloat(await panel("fontSize"))).toBeCloseTo((13 * 18) / 14, 1);
      expect(parseFloat(await panel("lineHeight"))).toBeCloseTo((18 * 18) / 14, 1);

      // The reply card keeps its three quoted lines at the larger line.
      await bar.page.locator("[data-paseo-quote] >> button[data-action=reply]").click();
      expect(parseFloat(await panel("maxHeight"))).toBeCloseTo((54 * 18) / 14, 1);

      // Interface size changes while the card stays open (another tab, or Settings and back): the card follows.
      await bar.page.evaluate(() => {
        window.savedSettings.set("@paseo:app-settings", JSON.stringify({ uiBaseFontSize: 21 }));
        window.dispatchEvent(new Event("storage"));
      });
      expect(await panel("fontSize")).toBe("19.5px");

      // A corrupt saved size is clamped to Paseo's 10–21 range.
      await bar.page.evaluate(() => {
        window.savedSettings.set("@paseo:app-settings", JSON.stringify({ uiBaseFontSize: 100 }));
        window.dispatchEvent(new Event("storage"));
      });
      expect(await panel("fontSize")).toBe("19.5px");
      await bar.page.keyboard.press("Escape");

      await bar.page.evaluate(() => window.getSelection().removeAllRanges());
      await bar.page.evaluate(() => localStorage.removeItem("@paseo:app-settings"));
      await bar.select();
      expect(await panel("fontSize")).toBe("13px");
      expect(await panel("lineHeight")).toBe("18px");
    } finally {
      await bar.page.evaluate(() => {
        if (window.realStorage) Object.defineProperty(window, "localStorage", window.realStorage);
        else delete window.localStorage;
      });
    }
  });

  it("keeps its toolbar at Paseo's pointer size whatever the interface size", async () => {
    await bar.page.evaluate(() => window.getSelection().removeAllRanges());
    await bar.select();
    const sizes = await bar.page.locator("[data-paseo-quote]").evaluate((host) => {
      const box = (selector) => host.shadowRoot.querySelector(selector).getBoundingClientRect();
      return { quote: box("[data-action=quote]").height, reply: box("[data-action=reply]"), glyph: box("[data-action=reply] svg").width };
    });
    expect(sizes).toEqual({ quote: 28, reply: expect.objectContaining({ width: 28, height: 28 }), glyph: 16 });
  });
});
