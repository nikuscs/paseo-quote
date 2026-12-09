import {
  useTranslation,
  type PluginButtonIconProps,
  type PluginClientContext,
  type PluginHostProps,
} from "@getpaseo/plugin/client";
import { Modal, ScrollView } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useState, type ComponentType } from "react";
import { Pressable, Text } from "react-native";
import { messages } from "./i18n";
import { fontPx, fontScale } from "./type";
import { QuoteSheet } from "./quote-sheet";

interface ComposerPillPopoverProps extends PluginHostProps {
  close(): void;
  workspaceId?: string;
  agentId?: string;
}

interface ComposerPillItemProps extends PluginHostProps {
  workspaceId: string;
  agentId: string;
  openPopover(Content: ComponentType<ComposerPillPopoverProps>): void;
}

interface DeclarativePillClient {
  addComposerPillItem?: (contribution: {
    id: string;
    title: ReturnType<typeof messages.message>;
    Component: ComponentType<ComposerPillItemProps>;
  }) => () => void;
}

/**
 * Registers the label-only Quote pill via `addComposerPillItem` when the Paseo app supports it.
 * Returns the cleanup function, or null on older apps that only expose `addComposerPill`.
 */
export function registerDeclarativeMobilePill(client: PluginClientContext): (() => void) | null {
  const { addComposerPillItem } = client as PluginClientContext & DeclarativePillClient;
  if (typeof addComposerPillItem !== "function") return null;

  return addComposerPillItem({
    id: "quote",
    title: messages.message("pill.title"),
    Component: QuoteMobilePill,
  });
}

function QuoteMobilePill({ theme, workspaceId, agentId, openPopover }: ComposerPillItemProps) {
  const { t } = useTranslation(messages);
  const label = t("pill.label");
  const scale = fontScale(theme);
  const title = t("pill.title");

  const open = useCallback(() => {
    function QuotePopover(popoverProps: ComposerPillPopoverProps) {
      return (
        <ScrollView contentContainerStyle={{ padding: 12 }}>
          <QuoteSheet
            {...popoverProps}
            context="agent"
            workspaceId={popoverProps.workspaceId ?? workspaceId}
            agentId={popoverProps.agentId ?? agentId}
          />
        </ScrollView>
      );
    }
    openPopover(QuotePopover);
  }, [agentId, openPopover, workspaceId]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={open}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        minHeight: 32,
        paddingHorizontal: 12,
        paddingVertical: 4,
        borderRadius: 9999,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: pressed ? theme.colors.surface2 : theme.colors.surface1,
        flexShrink: 1,
        minWidth: 0,
        maxWidth: 160,
      })}
    >
      <Text
        numberOfLines={1}
        style={{ fontSize: fontPx(scale, 13), color: theme.colors.foregroundMuted, flexShrink: 1 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Fallback for apps that only support `addComposerPill`: opens `QuoteSheet` in a host `Modal`
 * sheet driven by an `action` button so neither the leading icon nor the popover chevron is drawn.
 */
export function createQuoteModalPillController() {
  let open = false;
  const listeners = new Set<(next: boolean) => void>();

  const setOpen = (next: boolean) => {
    open = next;
    for (const listener of listeners) listener(next);
  };

  function QuoteModalIcon(props: PluginButtonIconProps) {
    const { t } = useTranslation(messages);
    const [visible, setVisible] = useState(open);

    useEffect(() => {
      setVisible(open);
      listeners.add(setVisible);
      return () => {
        listeners.delete(setVisible);
      };
    }, []);

    const handleOpenChange = useCallback((next: boolean) => {
      setOpen(next);
    }, []);
    const close = useCallback(() => {
      setOpen(false);
    }, []);

    if (props.context !== "agent") return null;

    return (
      <Modal title={t("pill.title")} open={visible} onOpenChange={handleOpenChange}>
        <Modal.Content>{visible ? <QuoteSheet {...props} close={close} /> : null}</Modal.Content>
      </Modal>
    );
  }

  return {
    Icon: QuoteModalIcon,
    open: () => setOpen(true),
    dispose: () => {
      open = false;
      listeners.clear();
    },
  };
}
