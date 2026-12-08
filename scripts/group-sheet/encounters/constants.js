import {
  DEFAULT_ENVIRONMENT_PROFILES,
  ENVIRONMENT_PROFILE_SCHEMA,
  ENVIRONMENT_SCENE_FLAG,
  ENVIRONMENT_SETTINGS,
} from "../../libs/environment-context.js";

export const MODULE_ID = "mk-shadowdark";
export const SUBMODULE = "Group Encounters";
export const CHAT_FLAG = "groupEncounter";
export const LEGACY_CHAT_FLAG = "encounterEngine";
export const SCENE_FLAG = ENVIRONMENT_SCENE_FLAG;
export const CARD_SELECTOR = ".mk-sd-encounter-card";

export const SETTINGS = Object.freeze({
  enabled: "groupEncountersEnabled",
  defaultTable: ENVIRONMENT_SETTINGS.defaultTable,
  profiles: ENVIRONMENT_SETTINGS.profiles,
  whisper: "encounterEngineWhisperToGm",
  showDice3d: "encounterEngineShowDice3d",
});

export const PROFILE_SCHEMA = ENVIRONMENT_PROFILE_SCHEMA;
export const DEFAULT_PROFILES = DEFAULT_ENVIRONMENT_PROFILES;
