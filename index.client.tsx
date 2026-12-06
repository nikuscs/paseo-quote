import { settingsRpc } from "@getpaseo/plugin";
import type { PluginButtonRegistration, PluginClientContext } from "@getpaseo/plugin/client";
import { Platform } from "react-native";
import { defaultFollowUps, messages } from "./client/i18n";
import { createQuoteModalPillController, registerDeclarativeMobilePill } from "./client/mobile-pill";
import { FollowUpSettings } from "./client/settings-screen";
import { SideChatPanel } from "./client/side-chat-panel";
import { installSelectionBar } from "./client/web";
import { quoteSettings, usableFollowUps, type FollowUp } from "./shared/settings";

interface AgentLike {
  id: string;
  workspaceId?: string | null;
  archivedAt?: string | null;
}

export default function contribute(client: PluginClientContext) {
  const removeSettings = client.addSettingsScreen({
    id: "follow-ups",
    title: messages.message("settings.title"),
    icon: "TextQuote",
    Component: FollowUpSettings,
  });
  const removePanel = client.addWorkspacePanel({
    id: "side-chat",
    title: "Side chat",
    icon: "MessagesSquare",
    context: "agent",
    locations: ["explorer", "workspace"],
    Component: SideChatPanel,
  });
  // Web and desktop quote from a bar over selected chat text. Phones cannot extend the system
  // selection menu, so they get a composer pill that opens the quote sheet.
  const removeQuoting = Platform.OS === "web" ? contributeSelectionBar(client) : contributePills(client);
  return () => {
    removeQuoting();
    removePanel();
    removeSettings();
  };
}

function contributeSelectionBar(client: PluginClientContext) {
  // The bar is plain DOM outside React, so it keeps the last phrases read and rereads them each
  // time it opens; an edit shows up from the next selection on. Null means the user never saved
  // any, so the defaults follow the app's language.
  const t: Parameters<typeof defaultFollowUps>[0] = (key) => client.i18n.t(messages, key);
  let saved: readonly FollowUp[] | null = null;
  let reading = false;
  const refresh = () => {
    if (reading) return;
    reading = true;
    client
      .rpc(settingsRpc(quoteSettings.id).read, {})
      .then((result) => {
        if (result.status !== "ready") return;
        const parsed = quoteSettings.schema.safeParse(result.values);
        if (parsed.success) saved = parsed.data.followUps ?? null;
      })
      .catch(() => {
        // Keep the phrases already loaded.
      })
      .finally(() => {
        reading = false;
      });
  };
  refresh();
  return installSelectionBar(client, {
    followUps: () => usableFollowUps(saved ?? defaultFollowUps(t)),
    refresh,
  });
}

function contributePills(client: PluginClientContext) {
  // Prefer declarative composer pills so the mobile pill renders only its label with no icons.
  const removeDeclarative = registerDeclarativeMobilePill(client);
  if (removeDeclarative) return removeDeclarative;

  // One pill per agent, keyed by agent id, remembering the workspace it was registered in.
  const pills = new Map<
    string,
    { workspaceId: string; pill: PluginButtonRegistration; dispose(): void }
  >();
  const lifetime = new AbortController();
  let stopped = false;

  const remove = (agentId: string) => {
    const existing = pills.get(agentId);
    if (!existing) return;
    existing.dispose();
    existing.pill.remove();
    pills.delete(agentId);
  };

  const register = (agent: AgentLike) => {
    if (stopped) return;
    if (!agent.workspaceId || agent.archivedAt) {
      remove(agent.id);
      return;
    }
    // Agent updates arrive on every status change. Re-registering would close an open sheet.
    if (pills.get(agent.id)?.workspaceId === agent.workspaceId) return;
    remove(agent.id);
    const modal = createQuoteModalPillController();
    const pill = client.addComposerPill({
      id: "quote",
      workspaceId: agent.workspaceId,
      agentId: agent.id,
      button: {
        title: messages.message("pill.title"),
        icon: modal.Icon,
        label: messages.message("pill.label"),
        behavior: { kind: "action", onPress: modal.open },
      },
    });
    pills.set(agent.id, { workspaceId: agent.workspaceId, pill, dispose: modal.dispose });
  };

  void client.paseo.agents
    .list({ subscribe: {}, signal: lifetime.signal })
    .then(({ subscription }) => {
      subscription.subscribe({
        snapshot: ({ entries }) => {
          const live = new Set(entries.map(({ agent }) => agent.id));
          for (const agentId of [...pills.keys()]) if (!live.has(agentId)) remove(agentId);
          for (const { agent } of entries) register(agent);
        },
        update: (message) => {
          if (message.type !== "agent_update") return;
          const update = message.payload;
          if (update.kind === "remove") remove(update.agentId);
          else register(update.agent);
        },
      });
      return undefined;
    })
    .catch((error: unknown) => {
      if (!stopped) console.error("[quote] agent observation failed", error);
    });

  return () => {
    stopped = true;
    lifetime.abort();
    for (const agentId of [...pills.keys()]) remove(agentId);
  };
}
