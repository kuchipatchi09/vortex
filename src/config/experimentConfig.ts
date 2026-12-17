import { learningProfiles } from "./learningProfiles";
export { baselineLearning, type LearningProfile } from "./learningProfiles";
export const optimizedLearning = learningProfiles.find(
  (profile) => profile.name === "energy-rms-high-4",
)!;
export const model = {
  learning: optimizedLearning,
  referenceKnots: 35,
  referencePower: 4_480_000,
  base: 50_000,
  cruiseKnots: 30,
  minKnots: 5,
  ecoRatio: 0.85,
  energyCostScale: 3_600_000_000,
  radius: 650,
  hours: 24,
  episodes: 200_000,
  maxSteps: 300,
  clearanceMeters: 180,
  evaluationInterval: 50,
  validationSeed: 284729,
  validationTrials: 8,
  validationUncertainty: 10,
  persistenceChecks: 3,
  trainingSeed: 719,
  seed: 87531,
  rho: 0.86,
};
export const trainingOptions = [20000, 100000, 200000] as const;
export const defaults = {
  budget: 15_000_000,
  trials: 50,
  min: 90,
  energy: 50,
  risk: 30,
};
export type Settings = typeof defaults;
export const levels = Array.from({ length: 11 }, (_, i) => 5 * i);
export const names = ["직진", "A*", "강화학습"];
export const colors = ["#7D8B99", "#D29922", "#2F81F7"];
