import type { Principal } from '@dfinity/principal';
import type { ActorMethod } from '@dfinity/agent';
import type { IDL } from '@dfinity/candid';

export interface ChatMessage {
  'sender' : Principal,
  'message' : string,
  'timestamp' : Timestamp,
  'raceId' : [] | [RaceId],
}
export interface FileReference { 'hash' : string, 'path' : string }
export type NftId = string;
export interface NftRental {
  'renter' : [] | [Principal],
  'rentalPrice' : TokenAmount,
  'owner' : Principal,
  'isAvailable' : boolean,
  'nftId' : NftId,
  'rentalStart' : [] | [Timestamp],
  'rentalEnd' : [] | [Timestamp],
}
export interface Player {
  'principal' : Principal,
  'hasNitro' : boolean,
  'nftId' : NftId,
  'wager' : TokenAmount,
  'position' : PlayerPosition,
}
export type PlayerPosition = bigint;
export interface Race {
  'id' : RaceId,
  'startTime' : [] | [Timestamp],
  'status' : RaceStatus,
  'creator' : Principal,
  'endTime' : [] | [Timestamp],
  'winner' : [] | [Principal],
  'trackId' : string,
  'players' : Array<Player>,
  'weather' : WeatherCondition,
  'prizePool' : TokenAmount,
}
export type RaceId = string;
export type RaceStatus = { 'pending' : null } |
  { 'completed' : null } |
  { 'inProgress' : null };
export interface ShoppingItem {
  'productName' : string,
  'currency' : string,
  'quantity' : bigint,
  'priceInCents' : bigint,
  'productDescription' : string,
}
export interface StripeConfiguration {
  'allowedCountries' : Array<string>,
  'secretKey' : string,
}
export type StripeSessionStatus = {
    'completed' : { 'userPrincipal' : [] | [string], 'response' : string }
  } |
  { 'failed' : { 'error' : string } };
export type Timestamp = bigint;
export interface Tip {
  'to' : Principal,
  'from' : Principal,
  'timestamp' : Timestamp,
  'raceId' : RaceId,
  'amount' : TokenAmount,
}
export type TokenAmount = bigint;
export interface TransformationInput {
  'context' : Uint8Array | number[],
  'response' : http_request_result,
}
export interface TransformationOutput {
  'status' : bigint,
  'body' : Uint8Array | number[],
  'headers' : Array<http_header>,
}
export interface UserProfile { 'name' : string }
export type UserRole = { 'admin' : null } |
  { 'user' : null } |
  { 'guest' : null };
export type WeatherCondition = { 'fog' : null } |
  { 'clear' : null } |
  { 'rain' : null } |
  { 'wind' : null };
export interface http_header { 'value' : string, 'name' : string }
export interface http_request_result {
  'status' : bigint,
  'body' : Uint8Array | number[],
  'headers' : Array<http_header>,
}
export interface _SERVICE {
  'assignCallerUserRole' : ActorMethod<[Principal, UserRole], undefined>,
  'completeRace' : ActorMethod<[RaceId, Principal], undefined>,
  'createCheckoutSession' : ActorMethod<
    [Array<ShoppingItem>, string, string],
    string
  >,
  'createNftRental' : ActorMethod<[NftId, TokenAmount], undefined>,
  'createRace' : ActorMethod<
    [RaceId, string, WeatherCondition, TokenAmount, NftId],
    undefined
  >,
  'depositTokens' : ActorMethod<[TokenAmount], undefined>,
  'dropFileReference' : ActorMethod<[string], undefined>,
  'enterPracticeRace' : ActorMethod<[], undefined>,
  'getActivePlayerCount' : ActorMethod<[], bigint>,
  'getAllRaces' : ActorMethod<[], Array<Race>>,
  'getBalance' : ActorMethod<[], TokenAmount>,
  'getCallerUserProfile' : ActorMethod<[], [] | [UserProfile]>,
  'getCallerUserRole' : ActorMethod<[], UserRole>,
  'getChatMessages' : ActorMethod<[[] | [RaceId]], Array<ChatMessage>>,
  'getFileReference' : ActorMethod<[string], FileReference>,
  'getRace' : ActorMethod<[RaceId], [] | [Race]>,
  'getStripeSessionStatus' : ActorMethod<[string], StripeSessionStatus>,
  'getTips' : ActorMethod<[RaceId], Array<Tip>>,
  'getUserProfile' : ActorMethod<[Principal], [] | [UserProfile]>,
  'initializeAccessControl' : ActorMethod<[], undefined>,
  'isCallerAdmin' : ActorMethod<[], boolean>,
  'isStripeConfigured' : ActorMethod<[], boolean>,
  'joinRace' : ActorMethod<[RaceId, NftId, TokenAmount], undefined>,
  'listAvailableNftRentals' : ActorMethod<[], Array<NftRental>>,
  'listFileReferences' : ActorMethod<[], Array<FileReference>>,
  'registerFileReference' : ActorMethod<[string, string], undefined>,
  'rentNft' : ActorMethod<[NftId], undefined>,
  'saveCallerUserProfile' : ActorMethod<[UserProfile], undefined>,
  'sendChatMessage' : ActorMethod<[string, [] | [RaceId]], undefined>,
  'setStripeConfiguration' : ActorMethod<[StripeConfiguration], undefined>,
  'startRace' : ActorMethod<[RaceId], undefined>,
  'tipRacer' : ActorMethod<[Principal, TokenAmount, RaceId], undefined>,
  'transform' : ActorMethod<[TransformationInput], TransformationOutput>,
  'withdrawTokens' : ActorMethod<[TokenAmount], undefined>,
}
export declare const idlFactory: IDL.InterfaceFactory;
export declare const init: (args: { IDL: typeof IDL }) => IDL.Type[];
