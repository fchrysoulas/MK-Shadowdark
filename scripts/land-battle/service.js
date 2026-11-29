import { MODULE_ID, BATTLE_FLAG, BattleError, applyBattleCommand, normalizeBattle, snapshotWarband } from "./model.js";

const SOCKET = `module.${MODULE_ID}`;
const MESSAGE = "landBattle";

export class LandBattleService {
  constructor(environment = globalThis) {
    this.env = environment;
    this.queues = new Map();
    this.pending = new Map();
    this.completed = new Map();
  }

  get gm() { return this.env.game?.users?.activeGM; }
  get authoritative() { return Boolean(this.gm?.id && this.gm.id === this.env.game?.user?.id); }
  read(scene) { return normalizeBattle(scene?.getFlag(MODULE_ID, BATTLE_FLAG)); }

  async execute(sceneId, command) {
    if (!this.env.game?.user?.isGM) throw new BattleError("gmOnly");
    if (!this.gm) throw new BattleError("needGM");
    const request = {
      kind: MESSAGE, action: "command", requestId: this.env.foundry.utils.randomID(),
      userId: this.env.game.user.id, sceneId, command,
    };
    if (this.authoritative) return this.enqueue(request);
    return new Promise((resolve, reject) => {
      const timer = this.env.setTimeout(() => {
        this.pending.delete(request.requestId);
        reject(new BattleError("timeout"));
      }, 12000);
      this.pending.set(request.requestId, { resolve, reject, timer });
      this.env.game.socket.emit(SOCKET, request);
    });
  }

  enqueue(request) {
    if (this.completed.has(request.requestId)) return this.completed.get(request.requestId);
    const task = (this.queues.get(request.sceneId) ?? Promise.resolve()).catch(() => {}).then(async () => {
      if (!this.authoritative) throw new BattleError("needGM");
      const user = this.env.game.users.get(request.userId);
      if (!user?.isGM || !user.active) throw new BattleError("gmOnly");
      const scene = this.env.game.scenes.get(request.sceneId);
      if (!scene) throw new BattleError("needScene");
      let command = request.command;
      if (command?.type === "addActor") {
        let actor;
        try {
          const document = await this.env.fromUuid(command.actorUuid);
          actor = document?.documentName === "Token" ? document.actor : document;
        } catch { throw new BattleError("npcOnly"); }
        const unit = snapshotWarband(actor, { id: this.env.foundry.utils.randomID(), side: command.side });
        command = { type: "add", unit, position: command.position };
      } else if (command?.type === "add") {
        // Only resolved NPC documents may introduce units through the public service.
        throw new BattleError("npcOnly");
      }
      const state = applyBattleCommand(this.read(scene), command);
      if (!this.authoritative) throw new BattleError("needGM");
      await scene.setFlag(MODULE_ID, BATTLE_FLAG, state);
      return state;
    });
    this.queues.set(request.sceneId, task);
    this.completed.set(request.requestId, task);
    const cleanup = () => {
      if (this.queues.get(request.sceneId) === task) this.queues.delete(request.sceneId);
      // Bound duplicate suppression without keeping Scene data alive indefinitely.
      if (this.completed.size > 200) this.completed.delete(this.completed.keys().next().value);
    };
    task.then(cleanup, cleanup);
    return task;
  }

  async onMessage(message) {
    if (message?.kind !== MESSAGE) return;
    if (message.action === "command" && this.authoritative) {
      try {
        await this.enqueue(message);
        this.env.game.socket.emit(SOCKET, { kind: MESSAGE, action: "ack", requestId: message.requestId, userId: this.gm.id });
      } catch (error) {
        this.env.game.socket.emit(SOCKET, {
          kind: MESSAGE, action: "ack", requestId: message.requestId, userId: this.gm?.id,
          error: error instanceof BattleError ? error.key : "saveFailed",
        });
      }
    } else if (message.action === "ack" && message.userId === this.gm?.id) {
      const pending = this.pending.get(message.requestId);
      if (!pending) return;
      this.env.clearTimeout(pending.timer);
      this.pending.delete(message.requestId);
      if (message.error) pending.reject(new BattleError(message.error));
      else pending.resolve();
    }
  }

  register() {
    this.env.game?.socket?.on(SOCKET, message => { void this.onMessage(message); });
  }
}
