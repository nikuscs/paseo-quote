import type { PluginHostProps } from "@getpaseo/plugin/client";

type Theme = PluginHostProps["theme"];

/**
 * COMPAT(pluginFontSize): the published SDK's `PluginTheme` carries colors only; hosts with the
 * `theme.fontSize` ramp send it, older ones send nothing. Drop the cast once the SDK types it.
 * A self-contained copy of `@nikuscs/paseo-ui/type`: this plugin builds standalone.
 */
interface HostFontSizes {
  readonly sm: number;
  readonly base: number;
}

/** Paseo's canonical `FONT_SIZE.base` on every platform (`styles/theme.ts` and `appearance/apply.ts`). */
const DEFAULT_BASE = 14;

const validSize = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

/** The host's scaled `sm`/`base` sizes, or undefined on hosts that send no ramp. */
function hostFontSizes(theme: Theme): HostFontSizes | undefined {
  const sizes = (theme as Theme & { fontSize?: Partial<HostFontSizes> }).fontSize;
  if (!validSize(sizes?.base)) return undefined;
  return { base: sizes.base, sm: validSize(sizes.sm) ? sizes.sm : Math.round((12 * sizes.base) / DEFAULT_BASE) };
}

/** Ratio of the user's interface size to Paseo's canonical base of 14; 1 on older hosts without a ramp. */
function fontScale(theme: Theme): number {
  const sizes = hostFontSizes(theme);
  return sizes ? sizes.base / DEFAULT_BASE : 1;
}

/** A size authored at the default interface size, scaled to the user's: `fontPx(scale, 13)`. */
function fontPx(scale: number, px: number): number {
  return scale === 1 ? px : Math.round(px * scale);
}

/** Paseo's default Settings → Appearance → Code size, the same on every platform. */
const DEFAULT_CODE_SIZE = 12;

/**
 * Code text follows Code size, never Interface size (Paseo's `fontSize.code`): its size and a line
 * at the authored 17/12 ratio. Older hosts keep 12 on 17.
 */
function codeFont(theme: Theme): { fontSize: number; lineHeight: number } {
  const code = (theme as Theme & { fontSize?: { code?: unknown } }).fontSize?.code;
  const fontSize = validSize(code) ? code : DEFAULT_CODE_SIZE;
  return { fontSize, lineHeight: Math.round((fontSize * 17) / DEFAULT_CODE_SIZE) };
}

export { codeFont, fontPx, fontScale, hostFontSizes };
