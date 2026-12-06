import { describe, expect, it } from "vitest";
import { displayText, joinBlocks, splitBlocks, splitSentences } from "../client/blocks";

describe("splitBlocks", () => {
  it("keeps code and tables whole, one block per top-level list item, and splits prose on blank lines", () => {
    const blocks = splitBlocks(
      ["Intro line", "", "- one", "  nested", "- two", "", "```ts", "const a = 1;", "", "const b = 2;", "```", "| a | b |", "| - | - |", "# Title"].join(
        "\n",
      ),
    );
    expect(blocks.map((block) => block.kind)).toEqual(["text", "list", "list", "code", "table", "heading"]);
    expect(blocks[1]!.text).toBe("- one\n  nested");
    expect(blocks[3]!.text).toBe("```ts\nconst a = 1;\n\nconst b = 2;\n```");
  });
});

describe("splitSentences and joinBlocks", () => {
  it("splits prose into sentences that rejoin as written", () => {
    const [block] = splitBlocks("First one here. Second one there! Third, e.g. this one?");
    const parts = splitSentences(block!, "k");
    expect(parts.map((part) => part.text)).toEqual(["First one here.", "Second one there!", "Third, e.g. this one?"]);
    expect(joinBlocks(parts)).toBe("First one here. Second one there! Third, e.g. this one?");
  });
});

describe("displayText", () => {
  it("drops Markdown marks from prose and fences from code", () => {
    expect(displayText({ kind: "text", text: "## **Bold** and `code` and [a link](https://x.y) and ~~gone~~" })).toBe(
      "Bold and code and a link and gone",
    );
    expect(displayText({ kind: "list", text: "- [x] done\n- plain" })).toBe("☑ done\n• plain");
    expect(displayText({ kind: "code", text: "```ts\nlet a;\n```" })).toBe("let a;");
  });

  it.each<[string, string]>([
    ["src/**/*.ts and **/*.js", "src/**/*.ts and **/*.js"],
    ["__init__ and __main__", "init and main"],
    ["a ** b ** c", "a ** b ** c"],
    ["**bold** and __bold__ ~~gone~~", "bold and bold gone"],
    ["**a **b** c**", "a **b c**"],
    ["** not closed", "** not closed"],
    ["~~a ~~b~~ c~~", "a ~~b c~~"],
    ["***x***", "x"],
    ["**a\rb** **c**", "**a\rb** c"],
    ["__a__b__", "ab__"],
    ["**a** **", "a **"],
    ["x**y**z", "xyz"],
    ["**~~a~~**", "a"],
  ])("strips emphasis marks the way it always did: %j", (text, shown) => {
    expect(displayText({ kind: "text", text })).toBe(shown);
  });

  it("reads a long line of markers that never close in one pass", () => {
    for (const marker of ["**", "__", "~~"]) {
      const started = performance.now();
      displayText({ kind: "text", text: `${marker}a `.repeat(16_000) + "end" });
      expect(performance.now() - started).toBeLessThan(200);
    }
  });
});
