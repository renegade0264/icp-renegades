export const idlFactory = ({ IDL }) => {
  const UserRole = IDL.Variant({
    'admin' : IDL.Null,
    'user' : IDL.Null,
    'guest' : IDL.Null,
  });
  const RaceId = IDL.Text;
  const ShoppingItem = IDL.Record({
    'productName' : IDL.Text,
    'currency' : IDL.Text,
    'quantity' : IDL.Nat,
    'priceInCents' : IDL.Nat,
    'productDescription' : IDL.Text,
  });
  const NftId = IDL.Text;
  const TokenAmount = IDL.Nat;
  const WeatherCondition = IDL.Variant({
    'fog' : IDL.Null,
    'clear' : IDL.Null,
    'rain' : IDL.Null,
    'wind' : IDL.Null,
  });
  const Timestamp = IDL.Int;
  const RaceStatus = IDL.Variant({
    'pending' : IDL.Null,
    'completed' : IDL.Null,
    'inProgress' : IDL.Null,
  });
  const PlayerPosition = IDL.Nat;
  const Player = IDL.Record({
    'principal' : IDL.Principal,
    'hasNitro' : IDL.Bool,
    'nftId' : NftId,
    'wager' : TokenAmount,
    'position' : PlayerPosition,
  });
  const Race = IDL.Record({
    'id' : RaceId,
    'startTime' : IDL.Opt(Timestamp),
    'status' : RaceStatus,
    'creator' : IDL.Principal,
    'endTime' : IDL.Opt(Timestamp),
    'winner' : IDL.Opt(IDL.Principal),
    'trackId' : IDL.Text,
    'players' : IDL.Vec(Player),
    'weather' : WeatherCondition,
    'prizePool' : TokenAmount,
  });
  const UserProfile = IDL.Record({ 'name' : IDL.Text });
  const ChatMessage = IDL.Record({
    'sender' : IDL.Principal,
    'message' : IDL.Text,
    'timestamp' : Timestamp,
    'raceId' : IDL.Opt(RaceId),
  });
  const FileReference = IDL.Record({ 'hash' : IDL.Text, 'path' : IDL.Text });
  const StripeSessionStatus = IDL.Variant({
    'completed' : IDL.Record({
      'userPrincipal' : IDL.Opt(IDL.Text),
      'response' : IDL.Text,
    }),
    'failed' : IDL.Record({ 'error' : IDL.Text }),
  });
  const Tip = IDL.Record({
    'to' : IDL.Principal,
    'from' : IDL.Principal,
    'timestamp' : Timestamp,
    'raceId' : RaceId,
    'amount' : TokenAmount,
  });
  const NftRental = IDL.Record({
    'renter' : IDL.Opt(IDL.Principal),
    'rentalPrice' : TokenAmount,
    'owner' : IDL.Principal,
    'isAvailable' : IDL.Bool,
    'nftId' : NftId,
    'rentalStart' : IDL.Opt(Timestamp),
    'rentalEnd' : IDL.Opt(Timestamp),
  });
  const StripeConfiguration = IDL.Record({
    'allowedCountries' : IDL.Vec(IDL.Text),
    'secretKey' : IDL.Text,
  });
  const http_header = IDL.Record({ 'value' : IDL.Text, 'name' : IDL.Text });
  const http_request_result = IDL.Record({
    'status' : IDL.Nat,
    'body' : IDL.Vec(IDL.Nat8),
    'headers' : IDL.Vec(http_header),
  });
  const TransformationInput = IDL.Record({
    'context' : IDL.Vec(IDL.Nat8),
    'response' : http_request_result,
  });
  const TransformationOutput = IDL.Record({
    'status' : IDL.Nat,
    'body' : IDL.Vec(IDL.Nat8),
    'headers' : IDL.Vec(http_header),
  });
  return IDL.Service({
    'assignCallerUserRole' : IDL.Func([IDL.Principal, UserRole], [], []),
    'completeRace' : IDL.Func([RaceId, IDL.Principal], [], []),
    'createCheckoutSession' : IDL.Func(
        [IDL.Vec(ShoppingItem), IDL.Text, IDL.Text],
        [IDL.Text],
        [],
      ),
    'createNftRental' : IDL.Func([NftId, TokenAmount], [], []),
    'createRace' : IDL.Func(
        [RaceId, IDL.Text, WeatherCondition, TokenAmount, NftId],
        [],
        [],
      ),
    'depositTokens' : IDL.Func([TokenAmount], [], []),
    'dropFileReference' : IDL.Func([IDL.Text], [], []),
    'enterPracticeRace' : IDL.Func([], [], []),
    'getActivePlayerCount' : IDL.Func([], [IDL.Nat], ['query']),
    'getAllRaces' : IDL.Func([], [IDL.Vec(Race)], ['query']),
    'getBalance' : IDL.Func([], [TokenAmount], ['query']),
    'getCallerUserProfile' : IDL.Func([], [IDL.Opt(UserProfile)], ['query']),
    'getCallerUserRole' : IDL.Func([], [UserRole], ['query']),
    'getChatMessages' : IDL.Func(
        [IDL.Opt(RaceId)],
        [IDL.Vec(ChatMessage)],
        ['query'],
      ),
    'getFileReference' : IDL.Func([IDL.Text], [FileReference], ['query']),
    'getRace' : IDL.Func([RaceId], [IDL.Opt(Race)], ['query']),
    'getStripeSessionStatus' : IDL.Func([IDL.Text], [StripeSessionStatus], []),
    'getTips' : IDL.Func([RaceId], [IDL.Vec(Tip)], ['query']),
    'getUserProfile' : IDL.Func(
        [IDL.Principal],
        [IDL.Opt(UserProfile)],
        ['query'],
      ),
    'initializeAccessControl' : IDL.Func([], [], []),
    'isCallerAdmin' : IDL.Func([], [IDL.Bool], ['query']),
    'isStripeConfigured' : IDL.Func([], [IDL.Bool], ['query']),
    'joinRace' : IDL.Func([RaceId, NftId, TokenAmount], [], []),
    'listAvailableNftRentals' : IDL.Func([], [IDL.Vec(NftRental)], []),
    'listFileReferences' : IDL.Func([], [IDL.Vec(FileReference)], ['query']),
    'registerFileReference' : IDL.Func([IDL.Text, IDL.Text], [], []),
    'rentNft' : IDL.Func([NftId], [], []),
    'saveCallerUserProfile' : IDL.Func([UserProfile], [], []),
    'sendChatMessage' : IDL.Func([IDL.Text, IDL.Opt(RaceId)], [], []),
    'setStripeConfiguration' : IDL.Func([StripeConfiguration], [], []),
    'startRace' : IDL.Func([RaceId], [], []),
    'tipRacer' : IDL.Func([IDL.Principal, TokenAmount, RaceId], [], []),
    'transform' : IDL.Func(
        [TransformationInput],
        [TransformationOutput],
        ['query'],
      ),
    'withdrawTokens' : IDL.Func([TokenAmount], [], []),
  });
};
export const init = ({ IDL }) => { return []; };
