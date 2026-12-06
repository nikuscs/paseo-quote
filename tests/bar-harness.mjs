import { readFileSync } from "node:fs";
import ts from "typescript";
import { chromium } from "playwright";

const SOURCES = ["web", "actions", "format"].map((name) => [
  `./${name}`,
  ts.transpileModule(readFileSync(new URL(`../client/${name}.ts`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText,
]);

const WRAPPERS = 10;
const fixture = `
<style>body { margin: 0; font: 14px sans-serif; } #terminal { height: 80px; overflow: auto; }</style>
<div data-testid="workspace-pane-1" style="background: rgb(24, 24, 27); color: rgb(230, 230, 230)">
  <div>
    <div data-testid="workspace-tab-agent_a0" aria-selected="true">Agent</div>
    <div data-testid="workspace-tab-agent_a1" aria-selected="false" style="display: none">Other</div>
  </div>
  <div><textarea data-composer-input></textarea></div>
  <div id="body">${"<div>".repeat(WRAPPERS)}<div data-testid="agent-chat-scroll" id="chat"><p id="message">Some quoted markdown text to select</p></div>${"</div>".repeat(WRAPPERS)}</div>
</div>
<div id="terminal"><div style="height: 2000px">terminal output</div></div>`;

/** Counters the page keeps for everything the bar does to the DOM. */
const instrument = () => {
  const counts = { qsa: 0, computedStyle: 0, copyEvents: 0, timers: 0, listeners: 0, offsetReads: 0, refresh: 0 };
  window.counts = counts;
  const qsa = Element.prototype.querySelectorAll;
  Element.prototype.querySelectorAll = function (...args) {
    counts.qsa += 1;
    return qsa.apply(this, args);
  };
  const computedStyle = window.getComputedStyle;
  window.getComputedStyle = function (...args) {
    counts.computedStyle += 1;
    return computedStyle.apply(this, args);
  };
  const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    get() {
      counts.offsetReads += 1;
      return offsetWidth.get.call(this);
    },
  });
  for (const target of [document, window]) {
    const add = target.addEventListener;
    target.addEventListener = function (...args) {
      counts.listeners += 1;
      return add.apply(this, args);
    };
  }
  const setTimeout = window.setTimeout;
  window.setTimeout = function (...args) {
    counts.timers += 1;
    return setTimeout.apply(this, args);
  };
  document.addEventListener(
    "copy",
    (event) => {
      counts.copyEvents += 1;
      event.preventDefault();
      event.clipboardData.setData("text/plain", "**quoted** markdown");
    },
    true,
  );
  window.copies = [];
};

const load = (sources) => {
  const modules = {};
  const require = (id) => {
    if (id === "react-native") return { Platform: { OS: "web" } };
    if (id === "@getpaseo/plugin/client/react-native") {
      return { copyText: () => new Promise((resolve) => window.copies.push(resolve)) };
    }
    if (!modules[id]) {
      const exports = {};
      modules[id] = exports;
      new Function("require", "exports", sources[id])(require, exports);
    }
    return modules[id];
  };
  window.installSelectionBar = require("./web").installSelectionBar;
  window.hosts = [];
  window.addHost = () => {
    const client = { composers: () => [], paseo: {}, openPanel() {} };
    const cleanup = window.installSelectionBar(client, {
      followUps: () => [{ label: "More", text: "Tell me more" }],
      refresh: () => {
        window.counts.refresh += 1;
      },
    });
    window.hosts.push(cleanup);
  };
};

export async function openPage() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  await page.clock.install();
  await page.setContent(fixture);
  await page.evaluate(instrument);
  await page.evaluate(load, Object.fromEntries(SOURCES));
  return {
    page,
    close: () => browser.close(),
    /** The counters since the last call. */
    async counts() {
      return page.evaluate(() => {
        const snapshot = { ...window.counts };
        for (const key of Object.keys(window.counts)) window.counts[key] = 0;
        return snapshot;
      });
    },
    /** Selects the message text and lets the bar react, as a mouse release would. */
    async select() {
      await page.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector("#message"));
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        document.dispatchEvent(new Event("pointerup", { bubbles: true }));
      });
      await page.clock.runFor(1);
    },
  };
}
