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
});
