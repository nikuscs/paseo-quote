import type { PluginHostProps } from "@getpaseo/plugin/client";
import { Platform } from "react-native";

type Layout = PluginHostProps["layout"];

/**
 * Touch is the primary input, read once like Paseo's `hasTouchPrimaryPointer`. A self-contained
 * copy of `@nikuscs/paseo-ui/layout`'s gate: this plugin builds standalone.
 */
const browser = globalThis as { matchMedia?: (query: string) => { matches: boolean } };
const TOUCH_PRIMARY_POINTER =
  Platform.OS === "web" && typeof browser.matchMedia === "function" && browser.matchMedia("(pointer: coarse)").matches;

/** Paseo's control heights (`CONTROL_SIZES`, `HEADER_CONTROL_HEIGHT`): touch vs pointer, never interface size. */
function controlHeights(layout: Layout) {
  const touch = layout.compact || layout.platform !== "web" || TOUCH_PRIMARY_POINTER;
  return { sm: touch ? 32 : 28, md: touch ? 44 : 32, header: touch ? 32 : 26 };
}

export { controlHeights };
