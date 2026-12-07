import { ACTIVITY_KINDS } from "./constants.js";
import { getActivityStore, getGroupData } from "./activities.js";
import { MKGroupSheet } from "./sheet.js";
import { queueLinkedSheetRefresh } from "../libs/linked-sheet-refresh.js";

function rerenderOpenGroupSheets(updatedActor) {
  if (!updatedActor?.uuid) return;
  for (const app of Object.values(globalThis.ui?.windows ?? {})) {
    if (!(app instanceof MKGroupSheet) || !app.rendered) continue;

    const groupData = getGroupData(app.actor);

    const assignedActivityActors = ACTIVITY_KINDS.flatMap(kind => (
      Object.values(getActivityStore(groupData, kind) ?? {})
        .flatMap(activity => activity.actorUuids ?? [])
        .filter(Boolean)
    ));

    if (
      groupData.members.includes(updatedActor.uuid) ||
      groupData.warbands.includes(updatedActor.uuid) ||
      groupData.boats.includes(updatedActor.uuid) ||
      groupData.boatAssignments.some(boat => ["crew", "warbands"].some(kind => (
        boat[kind].some(entry => entry.actorUuid === updatedActor.uuid)
      ))) ||
      groupData.bastions.includes(updatedActor.uuid) ||
      assignedActivityActors.includes(updatedActor.uuid) ||
      app.actor.id === updatedActor.id
    ) {
      queueLinkedSheetRefresh(app);
    }
  }
}


export { rerenderOpenGroupSheets };
