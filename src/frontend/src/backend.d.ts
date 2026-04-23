import type { Principal } from "@icp-sdk/core/principal";
export interface Some<T> {
    __kind__: "Some";
    value: T;
}
export interface None {
    __kind__: "None";
}
export type Option<T> = Some<T> | None;
export interface RaceResult {
    submittedAt: Timestamp;
    raceId: bigint;
    marbleName: string;
    position: bigint;
    finishTime: number;
}
export type Timestamp = bigint;
export interface backendInterface {
    getRaceResults(raceId: bigint): Promise<Array<RaceResult>>;
    getTopTimes(): Promise<Array<RaceResult>>;
    submitRaceResult(raceId: bigint, marbleName: string, finishTime: number, position: bigint): Promise<void>;
}
