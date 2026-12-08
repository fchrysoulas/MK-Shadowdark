import { getGroupData } from "../group-sheet/activities.js";
import { isGroupActor, resolveActorFromUuid } from "../group-sheet/actors.js";
import { getGroupAssignments } from "../group-sheet/assignments.js";
import { buildGroupMemberStatus } from "../group-sheet/member-status.js";
import {
  encounterMessageData, rerollEncounterField, rerollEntireEncounter,
  revealEncounterMessage, stageEncounterMessage
} from "../group-sheet/encounters/chat.js";

export function installGmToolsIntegration(api) {
  api.gmToolsIntegration = {
    contractVersion: 1,
    capabilities: Object.freeze(["group", "memberStatus", "encounterData", "encounterActions"]),
    getGroupData, isGroupActor, resolveActorFromUuid, getGroupAssignments, buildGroupMemberStatus,
    encounterMessageData, rerollEncounterField, rerollEntireEncounter, revealEncounterMessage, stageEncounterMessage
  };
  // Older macros use these entry points; the extracted module owns their runtimes.
  for (const key of ["gmScreen", "sourceTables", "timePasses"]) {
    Object.defineProperty(api, key, {
      configurable: true, enumerable: true,
      get: () => {
        const tools = globalThis.game?.modules?.get?.("mk-sd-gm-tools");
        return tools?.active ? tools.api?.[key] : undefined;
      }
    });
  }
}
