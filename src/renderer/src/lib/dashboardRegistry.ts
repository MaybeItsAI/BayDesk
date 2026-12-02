import type {
  DashboardCardContribution,
  PluginCardViewModel,
  PluginSummary,
  PluginWidgetSize,
} from "../../../shared/types";
import {
  BUILTIN_WORKLOAD_CARD_CONTRIBUTION,
  BUILTIN_WORKLOAD_PLUGIN_ID,
  CANONICAL_CARD_ORDER,
  computeWorkloadMetric,
  CORE_GRID_CARDS,
  CORE_WORKSPACE_ONLY_CARDS,
  projectWorkloadTasks,
  type RegisteredCardGridBounds,
  type RegisteredDashboardCard,
  type WorkspaceMetricContext,
  type WorkspaceModuleCategory,
  type WorkspaceModuleMetric,
} from "./coreDashboardCards.ts";

export {
  BUILTIN_WORKLOAD_PLUGIN_ID,
  projectWorkloadTasks,
  type RegisteredCardGridBounds,
  type RegisteredDashboardCard,
  type WorkspaceMetricContext,
  type WorkspaceModuleCategory,
  type WorkspaceModuleMetric,
};

export interface DashboardRegistrySnapshot {
  version: number;
  cards: readonly RegisteredDashboardCard[];
  gridCards: readonly RegisteredDashboardCard[];
  workspaceCards: readonly RegisteredDashboardCard[];
}

function defaultGridBounds(size: PluginWidgetSize): RegisteredCardGridBounds {
  switch (size) {
    case "sm":
      return { minW: 3, minH: 2, maxW: 6, maxH: 5, defaultW: 4, defaultH: 2, multiInstance: false };
    case "md":
      return { minW: 3, minH: 2, maxW: 8, maxH: 6, defaultW: 6, defaultH: 3, multiInstance: false };
    case "lg":
      return { minW: 4, minH: 2, maxW: 12, maxH: 8, defaultW: 8, defaultH: 3, multiInstance: false };
    case "xl":
      return { minW: 6, minH: 2, maxW: 12, maxH: 8, defaultW: 12, defaultH: 3, multiInstance: false };
  }
}

function contributionToRegisteredCard(
  pluginId: string,
  source: "builtin" | "local",
  contrib: DashboardCardContribution,
  viewModel?: PluginCardViewModel
): RegisteredDashboardCard {
  const grid: RegisteredCardGridBounds = contrib.grid
    ? {
        minW: contrib.grid.minW,
        minH: contrib.grid.minH,
        maxW: contrib.grid.maxW,
        maxH: contrib.grid.maxH,
        defaultW: contrib.grid.defaultW,
        defaultH: contrib.grid.defaultH,
        multiInstance: Boolean(contrib.grid.multiInstance),
      }
    : defaultGridBounds(contrib.defaultSize);

  const isBuiltinWorkload =
    pluginId === BUILTIN_WORKLOAD_PLUGIN_ID && contrib.id === "workload";

  return {
    id: contrib.id,
    pluginId,
    source,
    title: contrib.title,
    shortLabel: contrib.shortLabel || contrib.title,
    description: contrib.description,
    category: contrib.category ?? "plugin",
    workspaceCategory: isBuiltinWorkload ? "insight" : "plugin",
    tonal: contrib.tonal ?? "mist",
    accentSwatch: contrib.accentSwatch ?? "#3b7bf8",
    defaultSize: contrib.defaultSize,
    allowedSizes: contrib.allowedSizes,
    grid,
    surfaces: contrib.surfaces && contrib.surfaces.length > 0 ? contrib.surfaces : ["grid"],
    defaultEnabled: Boolean(contrib.defaultEnabled),
    defaultWorkspaceEnabled: true,
    requiredData: contrib.requiredData,
    actions: contrib.actions,
    viewModel,
    getWorkspaceMetric: isBuiltinWorkload
      ? (ctx) => computeWorkloadMetric(projectWorkloadTasks(ctx.tasks), ctx.nowMs)
      : viewModel?.badge
        ? () => ({
            badge: viewModel.badge!,
            tone:
              viewModel.badgeTone === "danger"
                ? "danger"
                : viewModel.badgeTone === "urgent"
                  ? "urgent"
                  : viewModel.badgeTone === "accent"
                    ? "accent"
                    : "default",
          })
        : undefined,
  };
}

class UnifiedDashboardRegistry {
  private pluginCards = new Map<string, RegisteredDashboardCard>();
  private listeners = new Set<() => void>();
  private version = 0;
  private cachedSnapshot: DashboardRegistrySnapshot | null = null;

  constructor() {
    // Register builtin Workload plugin synchronously on init via the same plugin protocol
    this.registerPluginCard(
      contributionToRegisteredCard(
        BUILTIN_WORKLOAD_PLUGIN_ID,
        "builtin",
        BUILTIN_WORKLOAD_CARD_CONTRIBUTION
      ),
      false
    );
  }

  private invalidate(): void {
    this.version += 1;
    this.cachedSnapshot = null;
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): DashboardRegistrySnapshot => {
    if (this.cachedSnapshot) return this.cachedSnapshot;

    const allById = new Map<string, RegisteredDashboardCard>();
    for (const c of CORE_GRID_CARDS) allById.set(c.id, c);
    for (const c of CORE_WORKSPACE_ONLY_CARDS) allById.set(c.id, c);
    for (const [id, c] of this.pluginCards.entries()) {
      allById.set(id, c);
    }

    const cards: RegisteredDashboardCard[] = [];
    const pushed = new Set<string>();
    for (const id of CANONICAL_CARD_ORDER) {
      const card = allById.get(id);
      if (card) {
        cards.push(card);
        pushed.add(id);
      }
    }
    for (const [id, card] of allById.entries()) {
      if (!pushed.has(id)) cards.push(card);
    }

    this.cachedSnapshot = {
      version: this.version,
      cards,
      gridCards: cards.filter((c) => c.surfaces.includes("grid")),
      workspaceCards: cards.filter((c) => c.surfaces.includes("workspace")),
    };
    return this.cachedSnapshot;
  };

  getCard(id: string): RegisteredDashboardCard | undefined {
    return this.getSnapshot().cards.find((c) => c.id === id);
  }

  hasGridCard(id: string): boolean {
    return this.getSnapshot().gridCards.some((c) => c.id === id);
  }

  registerPluginCard(card: RegisteredDashboardCard, notify = true): () => void {
    this.pluginCards.set(card.id, card);
    if (notify) this.invalidate();
    return () => {
      if (this.pluginCards.get(card.id) === card) {
        this.pluginCards.delete(card.id);
        this.invalidate();
      }
    };
  }

  syncPlugins(plugins: readonly PluginSummary[]): void {
    const nextMap = new Map<string, RegisteredDashboardCard>();

    if (!plugins.some((p) => p.id === BUILTIN_WORKLOAD_PLUGIN_ID)) {
      nextMap.set(
        "workload",
        contributionToRegisteredCard(
          BUILTIN_WORKLOAD_PLUGIN_ID,
          "builtin",
          BUILTIN_WORKLOAD_CARD_CONTRIBUTION
        )
      );
    }

    for (const plugin of plugins) {
      const isActive =
        plugin.source === "builtin" || (plugin.enabled && plugin.status === "active");
      if (!isActive) continue;
      for (const card of plugin.contributions?.dashboardCards ?? []) {
        const vm = plugin.cardStates?.[card.id];
        nextMap.set(
          card.id,
          contributionToRegisteredCard(plugin.id, plugin.source, card, vm)
        );
      }
    }

    this.pluginCards = nextMap;
    this.invalidate();
  }
}

export const dashboardRegistry = new UnifiedDashboardRegistry();

export function subscribeDashboardRegistry(listener: () => void): () => void {
  return dashboardRegistry.subscribe(listener);
}

export function getDashboardRegistrySnapshot(): DashboardRegistrySnapshot {
  return dashboardRegistry.getSnapshot();
}

export function syncPluginsToDashboardRegistry(plugins: readonly PluginSummary[]): void {
  dashboardRegistry.syncPlugins(plugins);
}

export function registerCustomDashboardCard(card: RegisteredDashboardCard): () => void {
  return dashboardRegistry.registerPluginCard(card, true);
}
