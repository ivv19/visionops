export const difficulties: readonly string[];
export const intentions: readonly string[];
export const incidents: readonly string[];
export type Proportion = { count: number; total: number; rate: number | null };
type Quality = {
  missedRetakes: Proportion;
  falseRetakes: Proportion;
  actionableNotes: Proportion;
};
export type Summary = {
  schemaVersion: 1;
  coverage: {
    participants: number;
    recordedRounds: number;
    incompleteRounds: number;
    participantsMissingRound: number;
    pairedParticipants: number;
    visionOpsFirst: number;
    visionOpsBatchA: number;
  };
  time: {
    medianPairedSecondsSaved: number | null;
    visionOpsFaster: number;
    tied: number;
    visionOpsSlower: number;
  };
  comparison: Quality;
  visionOps: Quality;
  feedback: {
    difficulties: Record<string, number>;
    intentions: Record<string, number>;
    unfinishedReasons: Record<string, number>;
  };
};
export function summarizeCsvs(csvTexts: string[]): Summary;
