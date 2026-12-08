import { resolveActorFromUuid } from "./actors.js";
import { getGroupData } from "./activities.js";
import { getGroupItemQuantity } from "../libs/group-inventory-items.js";
import { depositGroupItem } from "../libs/stored-inventory-service.js";
import { deleteStoredInventoryItem } from "../libs/stored-inventory-ui.js";
import { numberOrZero } from "./utils.js";

export async function addItemToGroup(sheet, item) {
  if (!item || item.parent?.uuid === sheet.actor.uuid) return;
  const source = item.parent;
  if (source?.documentName === "Actor" && !source.pack && !source.inCompendium) {
    if (!game.user.isGM && (source.type !== "Player" || !source.testUserPermission?.(game.user, "OWNER")
      || !sheet.actor.testUserPermission?.(game.user, "OBSERVER"))) return;
    const sourceQuantity = getGroupItemQuantity(item);
    let quantity = sourceQuantity;
    if (sourceQuantity > 1) {
      const title = game.i18n.format("MK_SHADOWDARK.groupSheet.inventory.deposit", { name: item.name });
      quantity = await foundry.applications.api.DialogV2.prompt({
        window: { title }, rejectClose: false,
        content: `<label>${game.i18n.localize("MK_SHADOWDARK.groupSheet.inventory.depositQuantity")} <input type="number" name="quantity" min="1" max="${sourceQuantity}" value="${sourceQuantity}" step="1" required></label>`,
        ok: { callback: (_event, button) => button.form.elements.quantity.valueAsNumber }
      });
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > sourceQuantity) return;
    try {
      if (!await depositGroupItem(sheet.actor, item, quantity, sourceQuantity))
        ui.notifications.warn(game.i18n.localize("MK_SHADOWDARK.groupSheet.inventory.changed"));
    } catch (error) { ui.notifications.error(error.message); }
    return;
  }
  if (!sheet.isEditable) return;

  const itemData = item.toObject();
  delete itemData._id;
  itemData.folder = null;
  itemData.sort = 0;

  await sheet.actor.createEmbeddedDocuments("Item", [itemData]);
  sheet.render(false);
}

export async function trashInventoryCard(sheet, row) {
  return deleteStoredInventoryItem(sheet, row, {
    theme: "group", itemIdKey: "itemId",
    canManage: () => Boolean(sheet.isEditable && globalThis.game?.user?.isGM),
  });
}

export async function divideCoins(groupActor) {
  const groupData = getGroupData(groupActor);
  const memberActors = [];

  for (const uuid of groupData.members) {
    const actor = await resolveActorFromUuid(uuid);
    if (actor?.type === "Player") {
      memberActors.push(actor);
    }
  }

  if (memberActors.length === 0) {
    ui.notifications.warn("There are no player characters in this group.");
    return;
  }

  const coins = groupActor.system?.coins ?? {};
  const gp = numberOrZero(coins.gp);
  const sp = numberOrZero(coins.sp);
  const cp = numberOrZero(coins.cp);

  if (gp + sp + cp <= 0) {
    ui.notifications.warn("There is no party treasure to divide.");
    return;
  }

  const confirmed = await Dialog.confirm({
    title: "Divide Party Treasure",
    content: `
      <p>Divide party treasure between <strong>${memberActors.length}</strong> PCs?</p>
      <p>Remainders stay in the party treasury.</p>
    `,
    yes: () => true,
    no: () => false,
    defaultYes: false,
  });

  if (!confirmed) return;

  const shares = {
    gp: Math.floor(gp / memberActors.length),
    sp: Math.floor(sp / memberActors.length),
    cp: Math.floor(cp / memberActors.length),
  };

  const remainders = {
    gp: gp % memberActors.length,
    sp: sp % memberActors.length,
    cp: cp % memberActors.length,
  };

  for (const actor of memberActors) {
    const actorCoins = actor.system?.coins ?? {};

    await actor.update({
      "system.coins.gp": numberOrZero(actorCoins.gp) + shares.gp,
      "system.coins.sp": numberOrZero(actorCoins.sp) + shares.sp,
      "system.coins.cp": numberOrZero(actorCoins.cp) + shares.cp,
    });
  }

  await groupActor.update({
    "system.coins.gp": remainders.gp,
    "system.coins.sp": remainders.sp,
    "system.coins.cp": remainders.cp,
  });

  ui.notifications.info("Party treasure divided.");
}
