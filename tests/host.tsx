// The slice of the Paseo host the quote sheet and side chat read, as fakes a test drives.
import { attributes, flatten } from "@nikuscs/paseo-test-utils/react-native";
import { createElement, useRef, useSyncExternalStore, type ReactNode } from "react";

export const host = {
  paseo: null as never,
  agent: { status: "idle", title: "Side chat" } as { status: string; title: string },
  composer: { prompt: "", setPrompt() {}, focus: async () => {} },
  toasts: [] as string[],
};

const listeners = new Set<() => void>();
let composers: unknown[] = [host.composer];

/** A main-composer edit: the hook hands out a new handle, as Paseo's does on every keystroke. */
export function editComposer(prompt: string) {
  composers = [{ ...host.composer, prompt }];
  for (const listener of listeners) listener();
}

export function resetHost() {
  host.agent = { status: "idle", title: "Side chat" };
  host.toasts = [];
  composers = [host.composer];
}

type Params = Record<string, unknown>;

function translate(resources: unknown, key: string, params?: Params): string {
  const find = (path: string) => path.split(".").reduce<unknown>((node, part) => (node as Params | undefined)?.[part], resources);
  const plural = params && typeof params.count === "number" ? `${key}_${params.count === 1 ? "one" : "other"}` : key;
  const text = find(plural) ?? find(key);
  if (typeof text !== "string") return key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params?.[name] ?? ""));
}

export const client = {
  defineTranslations: (config: { resources: { en: unknown } }) => config,
  usePaseo: () => host.paseo,
  useComposers: () =>
    useSyncExternalStore(
      (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      () => composers,
    ),
  useSettings: () => ({ status: "ready", values: {}, revision: "1" }),
  useTranslation: (messages: { resources: { en: unknown } }) => ({
    t: (key: string, params?: Params) => translate(messages.resources.en, key, params),
  }),
  useAgent: (_agentId: string, select: (snapshot: typeof host.agent) => unknown) => select(host.agent),
};

function Field({ value, style, onChangeText, onKeyPress, ...props }: Params & { value?: string; style?: unknown; onChangeText?: (text: string) => void; onKeyPress?: (event: unknown) => void }) {
  return createElement("host-text-input", {
    ...attributes(props),
    "data-style": JSON.stringify(flatten(style)),
    value,
    ref: (element: (HTMLElement & { change?: unknown }) | null) => {
      if (element) element.change = onChangeText;
    },
  });
}

export const rn = { ScrollView: undefined as never, TextInput: undefined as never };

export const ui = {
  Loading: () => createElement("host-loading"),
  TextInput: Field,
  ScrollView: ({ style, children }: { style?: unknown; children?: ReactNode }) =>
    createElement("host-scroll-view", { "data-style": JSON.stringify(flatten(style)) }, children),
  useToast: () => {
    const toast = useRef({ show: (message: string) => host.toasts.push(message) });
    return toast.current;
  },
};

const wired = new WeakSet<HTMLElement>();

/** React Native's elements as custom elements that show their style and a-11y props, and take a press as a `click`. */
export async function reactNative() {
  const base = await import("@nikuscs/paseo-test-utils/react-native");
  function Pressable({ style, children, onPress, testID: _testID, ...props }: Params & { style?: unknown; children?: ReactNode; onPress?: () => void; testID?: string }) {
    return createElement(
      "rn-pressable",
      {
        ...attributes(props),
        "data-style": JSON.stringify(flatten(typeof style === "function" ? style({ pressed: false, hovered: false }) : style)),
        ref: (element: (HTMLElement & { press?: unknown }) | null) => {
          if (!element) return;
          element.press = onPress;
          if (!wired.has(element)) {
            wired.add(element);
            element.addEventListener("click", () => (element.press as (() => void) | undefined)?.());
          }
        },
      },
      children,
    );
  }
  return { ...base, Pressable, Platform: { OS: "web", select: (options: Params) => options.web ?? options.default } };
}

rn.ScrollView = ui.ScrollView as never;
rn.TextInput = ui.TextInput as never;
