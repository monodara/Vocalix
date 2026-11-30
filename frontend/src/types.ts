export type CauldronState =
  | "empty"
  | "partial"
  | "ready"
  | "brewing"
  | "crystallizing"
  | "completed"
  | "error";

export type MaterialId = "story" | "voice";
