const MODULE_ID = "mk-shadowdark";
const MODULES = [MODULE_ID, "mk-sd-character-sheet", "mk-sd-gm-tools"];
const MIGRATIONS = {
  [MODULE_ID]: ["detailedWoundsMigrationVersion", "damageTraitsMigrationVersion", "moraleMigrationVersion", "corpseTokenMigrationVersion"],
  "mk-sd-character-sheet": ["migrationVersion"],
  "mk-sd-gm-tools": ["migrationVersion"],
};

function label(environment, key, fallback) {
  const id = `MK_SHADOWDARK.supportReport.${key}`;
  const value = environment.game?.i18n?.localize?.(id);
  return value && value !== id ? value : fallback;
}

export function buildSupportReport(environment = globalThis) {
  const game = environment.game;
  const lines = ["MK-Shadowdark support report", `Foundry: ${game?.version ?? game?.release?.version ?? "unavailable"}`,
    `System: ${game?.system?.id ?? "unavailable"} ${game?.system?.version ?? "unavailable"}`];
  for (const id of MODULES) {
    const module = game?.modules?.get?.(id);
    lines.push(`${id}: ${module ? `${module.version ?? "unknown"} (${module.active ? "enabled" : "disabled"})` : "not installed"}`);
    if (!module?.active) continue;
    lines.push(`  API: ${module.api?.version ? "initialized" : "not ready or unavailable"}`);
    if (!module.api?.version) lines.push(`  Action: wait for startup, then reload ${id} if its API remains unavailable.`);
    for (const key of MIGRATIONS[id]) {
      let value;
      try { value = game?.settings?.get?.(id, key); } catch { value = undefined; }
      // Migration counters are allowlisted; never enumerate settings or document flags.
      lines.push(`  ${key}: ${typeof value === "number" || typeof value === "boolean" ? value : "unavailable"}`);
    }
  }
  const core = game?.modules?.get?.(MODULE_ID);
  const api = core?.active ? core.api : undefined;
  for (const [name, id] of [["characterSheetIntegration", "mk-sd-character-sheet"], ["gmToolsIntegration", "mk-sd-gm-tools"]]) {
    const bridge = api?.[name];
    const companion = game?.modules?.get?.(id);
    const status = api?.initialization?.[name];
    if (status === "failed") lines.push(`Initialization error: ${name} failed. Reload to retry and check the browser console.`);
    let connection;
    if (!companion) connection = `optional companion absent. Install ${id} to use this integration.`;
    else if (!companion.active) connection = `companion disabled. Enable ${id} to use this integration.`;
    else if (!bridge || status === "failed" || !companion.api?.version) connection = "unavailable. Check module startup and reload.";
    else if (bridge.contractVersion === undefined || companion.api.supportedCoreContractVersion === undefined) {
      connection = "contract undeclared. Update the modules together to verify compatibility.";
    } else if (bridge.contractVersion !== 1 || companion.api.supportedCoreContractVersion !== bridge.contractVersion) {
      connection = "incompatible contract. Update the modules together and reload.";
    } else connection = "connected (contract 1)";
    lines.push(`${name}: ${connection}`);
    if (bridge?.contractVersion !== undefined && bridge.contractVersion !== 1) {
      lines.push("  Core bridge: incompatible contract. Update MK-Shadowdark and its companion together.");
    }
  }
  const sheet = api?.characterSheetIntegration;
  const tools = api?.gmToolsIntegration;
  function available(bridge, capability, method) {
    return bridge?.contractVersion === 1 && Array.isArray(bridge.capabilities)
      && bridge.capabilities.includes(capability) && typeof method === "function";
  }
  const capabilities = {
    equipment: available(sheet, "equipment", sheet?.equipment?.getItemHandUse),
    sharedInventory: available(sheet, "sharedInventory", sheet?.inventory?.transferGroupInventoryItemToActor),
    boatAndBastionTransfers: available(sheet, "vaultTransfer", sheet?.inventory?.transferVaultItemToActor),
    wounds: available(sheet, "wounds", sheet?.wounds?.get) && typeof sheet.wounds.open === "function",
    group: available(tools, "group", tools?.getGroupData),
    groupStatus: available(tools, "memberStatus", tools?.buildGroupMemberStatus),
    encounterData: available(tools, "encounterData", tools?.encounterMessageData),
    encounterActions: available(tools, "encounterActions", tools?.stageEncounterMessage),
  };
  lines.push("Core capabilities:", ...Object.entries(capabilities).map(([key, ready]) => `  ${key}: ${ready ? "ready" : "unavailable"}`));
  if (core?.active && Object.values(capabilities).some(ready => !ready)) {
    lines.push("Action: reload after enabling MK-Shadowdark; if services remain unavailable, check module initialization errors and update the companion modules together.");
  } else if (!core?.active) {
    lines.push("Action: enable MK-Shadowdark for shared inventory, Boat/Bastion transfers and Group encounter actions.");
  }
  lines.push("Initialization: " + (game?.ready ? "Foundry ready" : "startup incomplete"));
  lines.push("No campaign contents, account details or authentication data are included.");
  return lines.join("\n");
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
}

export function openSupportReport(environment = globalThis) {
  if (!environment.game?.user?.isGM) return null;
  const DialogV2 = environment.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2 !== "function") return null;
  const report = buildSupportReport(environment);
  return new DialogV2({
    window: { title: label(environment, "title", "Support report") }, position: { width: 640 },
    form: { closeOnSubmit: false },
    content: `<textarea class="mk-support-report" readonly rows="22" aria-label="${escapeHtml(label(environment, "title", "Support report"))}">${escapeHtml(report)}</textarea>`,
    buttons: [
      { action: "copy", label: label(environment, "copy", "Copy report"), callback: async (_event, _button, dialog) => {
        try {
          await environment.navigator.clipboard.writeText(report);
        } catch {
          const preview = dialog?.element?.querySelector(".mk-support-report");
          preview?.focus();
          preview?.select();
          // LAN games can run over HTTP, where the asynchronous clipboard API is unavailable.
          let copied = false;
          try { copied = preview?.ownerDocument.execCommand?.("copy"); } catch { /* Manual copy remains available. */ }
          if (!copied) {
            environment.ui?.notifications?.warn?.(label(environment, "copyFailed", "Select the report text and copy it manually."));
            return;
          }
        }
        environment.ui?.notifications?.info?.(label(environment, "copied", "Support report copied."));
      } },
      { action: "close", label: label(environment, "close", "Close"), default: true, callback: (_event, _button, dialog) => dialog.close() },
    ],
  }).render(true);
}

export function getSupportReportMenuDefinition(environment = globalThis) {
  const FormApplicationBase = environment.foundry?.appv1?.api?.FormApplication;
  if (!FormApplicationBase) return null;
  class SupportReportMenu extends FormApplicationBase {
    render() { openSupportReport(environment); return this; }
  }
  return {
    name: "MK_SHADOWDARK.supportReport.title", label: "MK_SHADOWDARK.supportReport.open",
    hint: "MK_SHADOWDARK.supportReport.hint", icon: "fas fa-life-ring", type: SupportReportMenu, restricted: true,
  };
}
