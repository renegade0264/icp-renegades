import Cycles "mo:base/ExperimentalCycles";
import Nat "mo:base/Nat";
import AccessControl "authorization/access-control";
import Registry "blob-storage/registry";
import Stripe "stripe/stripe";
import OutCall "http-outcalls/outcall";
import Principal "mo:base/Principal";
import OrderedMap "mo:base/OrderedMap";
import Iter "mo:base/Iter";
import Debug "mo:base/Debug";
import Text "mo:base/Text";
import Time "mo:base/Time";
import Int "mo:base/Int";
import Array "mo:base/Array";

actor Main {
  let accessControlState = AccessControl.initState();
  let registry = Registry.new();
  transient let principalMap = OrderedMap.Make<Principal>(Principal.compare);
  transient let textMap = OrderedMap.Make<Text>(Text.compare);

  type RaceId = Text;
  type NftId = Text;
  type TokenAmount = Nat;
  type Timestamp = Int;
  type RaceStatus = { #pending; #inProgress; #completed };
  type WeatherCondition = { #clear; #rain; #wind; #fog };
  type PlayerPosition = Nat;

  type Player = {
    principal : Principal;
    nftId : NftId;
    wager : TokenAmount;
    position : PlayerPosition;
    hasNitro : Bool;
  };

  type Race = {
    id : RaceId;
    creator : Principal;
    players : [Player];
    status : RaceStatus;
    weather : WeatherCondition;
    trackId : Text;
    startTime : ?Timestamp;
    endTime : ?Timestamp;
    prizePool : TokenAmount;
    winner : ?Principal;
  };

  type NftRental = {
    owner : Principal;
    renter : ?Principal;
    nftId : NftId;
    rentalPrice : TokenAmount;
    isAvailable : Bool;
    rentalStart : ?Timestamp;
    rentalEnd : ?Timestamp;
  };

  type ChatMessage = {
    sender : Principal;
    message : Text;
    timestamp : Timestamp;
    raceId : ?RaceId;
  };

  type Tip = {
    from : Principal;
    to : Principal;
    amount : TokenAmount;
    raceId : RaceId;
    timestamp : Timestamp;
  };

  type UserProfile = {
    name : Text;
  };

  type Wallet = {
    balance : TokenAmount;
    lastUpdated : Timestamp;
  };

  var races = textMap.empty<Race>();
  var nftRentals = textMap.empty<NftRental>();
  var chatMessages = textMap.empty<ChatMessage>();
  var tips = textMap.empty<Tip>();
  var userProfiles = principalMap.empty<UserProfile>();
  var wallets = principalMap.empty<Wallet>();
  var stripeConfiguration : ?Stripe.StripeConfiguration = null;

  public shared ({ caller }) func initializeAccessControl() : async () {
    AccessControl.initialize(accessControlState, caller);
  };

  public query ({ caller }) func getCallerUserRole() : async AccessControl.UserRole {
    AccessControl.getUserRole(accessControlState, caller);
  };

  public shared ({ caller }) func assignCallerUserRole(user : Principal, role : AccessControl.UserRole) : async () {
    AccessControl.assignRole(accessControlState, caller, user, role);
  };

  public query ({ caller }) func isCallerAdmin() : async Bool {
    AccessControl.isAdmin(accessControlState, caller);
  };

  public query ({ caller }) func getCallerUserProfile() : async ?UserProfile {
    principalMap.get(userProfiles, caller);
  };

  public query func getUserProfile(user : Principal) : async ?UserProfile {
    principalMap.get(userProfiles, user);
  };

  public shared ({ caller }) func saveCallerUserProfile(profile : UserProfile) : async () {
    userProfiles := principalMap.put(userProfiles, caller, profile);
  };

  public shared ({ caller }) func createRace(
    raceId : RaceId,
    trackId : Text,
    weather : WeatherCondition,
    wagerAmount : TokenAmount,
    nftId : NftId,
  ) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can create races");
    };

    let player : Player = {
      principal = caller;
      nftId;
      wager = wagerAmount;
      position = 0;
      hasNitro = false;
    };

    let race : Race = {
      id = raceId;
      creator = caller;
      players = [player];
      status = #pending;
      weather;
      trackId;
      startTime = null;
      endTime = null;
      prizePool = wagerAmount;
      winner = null;
    };

    races := textMap.put(races, raceId, race);
  };

  public shared ({ caller }) func joinRace(
    raceId : RaceId,
    nftId : NftId,
    wagerAmount : TokenAmount,
  ) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can join races");
    };

    switch (textMap.get(races, raceId)) {
      case null { Debug.trap("Race not found") };
      case (?race) {
        if (race.status != #pending) {
          Debug.trap("Cannot join race: Race is not pending");
        };

        if (race.players.size() >= 10) {
          Debug.trap("Cannot join race: Maximum number of players reached");
        };

        let newPlayer : Player = {
          principal = caller;
          nftId;
          wager = wagerAmount;
          position = 0;
          hasNitro = false;
        };

        let updatedPlayers = Array.append(race.players, [newPlayer]);
        let updatedPrizePool = race.prizePool + wagerAmount;

        let updatedRace : Race = {
          id = race.id;
          creator = race.creator;
          players = updatedPlayers;
          status = race.status;
          weather = race.weather;
          trackId = race.trackId;
          startTime = race.startTime;
          endTime = race.endTime;
          prizePool = updatedPrizePool;
          winner = race.winner;
        };

        races := textMap.put(races, raceId, updatedRace);
      };
    };
  };

  public shared ({ caller }) func startRace(raceId : RaceId) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can start races");
    };

    switch (textMap.get(races, raceId)) {
      case null { Debug.trap("Race not found") };
      case (?race) {
        if (race.creator != caller) {
          Debug.trap("Unauthorized: Only the race creator can start the race");
        };

        if (race.status != #pending) {
          Debug.trap("Cannot start race: Race is not pending");
        };

        if (race.players.size() < 2) {
          Debug.trap("Cannot start race: At least 2 players required");
        };

        let updatedRace : Race = {
          id = race.id;
          creator = race.creator;
          players = race.players;
          status = #inProgress;
          weather = race.weather;
          trackId = race.trackId;
          startTime = ?Time.now();
          endTime = race.endTime;
          prizePool = race.prizePool;
          winner = race.winner;
        };

        races := textMap.put(races, raceId, updatedRace);
      };
    };
  };

  public shared ({ caller }) func completeRace(
    raceId : RaceId,
    winner : Principal,
  ) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can complete races");
    };

    switch (textMap.get(races, raceId)) {
      case null { Debug.trap("Race not found") };
      case (?race) {
        if (race.status != #inProgress) {
          Debug.trap("Cannot complete race: Race is not in progress");
        };

        let updatedRace : Race = {
          id = race.id;
          creator = race.creator;
          players = race.players;
          status = #completed;
          weather = race.weather;
          trackId = race.trackId;
          startTime = race.startTime;
          endTime = ?Time.now();
          prizePool = race.prizePool;
          winner = ?winner;
        };

        races := textMap.put(races, raceId, updatedRace);
      };
    };
  };

  public shared ({ caller }) func listAvailableNftRentals() : async [NftRental] {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can list NFT rentals");
    };

    let availableRentals = Iter.toArray(
      Iter.filter(
        textMap.vals(nftRentals),
        func(rental : NftRental) : Bool {
          rental.isAvailable;
        },
      )
    );

    availableRentals;
  };

  public shared ({ caller }) func createNftRental(
    nftId : NftId,
    rentalPrice : TokenAmount,
  ) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can create NFT rentals");
    };

    let rental : NftRental = {
      owner = caller;
      renter = null;
      nftId;
      rentalPrice;
      isAvailable = true;
      rentalStart = null;
      rentalEnd = null;
    };

    nftRentals := textMap.put(nftRentals, nftId, rental);
  };

  public shared ({ caller }) func rentNft(nftId : NftId) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can rent NFTs");
    };

    switch (textMap.get(nftRentals, nftId)) {
      case null { Debug.trap("NFT rental not found") };
      case (?rental) {
        if (not rental.isAvailable) {
          Debug.trap("NFT is not available for rent");
        };

        let updatedRental : NftRental = {
          owner = rental.owner;
          renter = ?caller;
          nftId = rental.nftId;
          rentalPrice = rental.rentalPrice;
          isAvailable = false;
          rentalStart = ?Time.now();
          rentalEnd = null;
        };

        nftRentals := textMap.put(nftRentals, nftId, updatedRental);
      };
    };
  };

  public shared ({ caller }) func sendChatMessage(
    message : Text,
    raceId : ?RaceId,
  ) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can send chat messages");
    };

    let chatMessage : ChatMessage = {
      sender = caller;
      message;
      timestamp = Time.now();
      raceId;
    };

    chatMessages := textMap.put(chatMessages, Text.concat(Principal.toText(caller), Int.toText(Time.now())), chatMessage);
  };

  public shared ({ caller }) func tipRacer(
    to : Principal,
    amount : TokenAmount,
    raceId : RaceId,
  ) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can tip racers");
    };

    let tip : Tip = {
      from = caller;
      to;
      amount;
      raceId;
      timestamp = Time.now();
    };

    tips := textMap.put(tips, Text.concat(Principal.toText(caller), Int.toText(Time.now())), tip);
  };

  public query func getRace(raceId : RaceId) : async ?Race {
    textMap.get(races, raceId);
  };

  public query func getAllRaces() : async [Race] {
    Iter.toArray(textMap.vals(races));
  };

  public query func getChatMessages(raceId : ?RaceId) : async [ChatMessage] {
    let filteredMessages = Iter.toArray(
      Iter.filter(
        textMap.vals(chatMessages),
        func(msg : ChatMessage) : Bool {
          switch (raceId) {
            case null { true };
            case (?id) {
              switch (msg.raceId) {
                case null { false };
                case (?msgId) { msgId == id };
              };
            };
          };
        },
      )
    );

    filteredMessages;
  };

  public query func getTips(raceId : RaceId) : async [Tip] {
    let filteredTips = Iter.toArray(
      Iter.filter(
        textMap.vals(tips),
        func(tip : Tip) : Bool {
          tip.raceId == raceId;
        },
      )
    );

    filteredTips;
  };

  public shared ({ caller }) func registerFileReference(path : Text, hash : Text) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can register file references");
    };
    Registry.add(registry, path, hash);
  };

  public query ({ caller }) func getFileReference(path : Text) : async Registry.FileReference {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can get file references");
    };
    Registry.get(registry, path);
  };

  public query ({ caller }) func listFileReferences() : async [Registry.FileReference] {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can list file references");
    };
    Registry.list(registry);
  };

  public shared ({ caller }) func dropFileReference(path : Text) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can drop file references");
    };
    Registry.remove(registry, path);
  };

  public shared ({ caller }) func depositTokens(amount : TokenAmount) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can deposit tokens");
    };

    let currentTime = Time.now();
    let currentBalance = switch (principalMap.get(wallets, caller)) {
      case null { 0 };
      case (?wallet) { wallet.balance };
    };

    let newWallet : Wallet = {
      balance = currentBalance + amount;
      lastUpdated = currentTime;
    };

    wallets := principalMap.put(wallets, caller, newWallet);
  };

  public query ({ caller }) func getBalance() : async TokenAmount {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can get balance");
    };

    switch (principalMap.get(wallets, caller)) {
      case null { 0 };
      case (?wallet) { wallet.balance };
    };
  };

  public shared ({ caller }) func withdrawTokens(amount : TokenAmount) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can withdraw tokens");
    };

    let currentTime = Time.now();
    let currentBalance = switch (principalMap.get(wallets, caller)) {
      case null { 0 };
      case (?wallet) { wallet.balance };
    };

    if (currentBalance < amount) {
      Debug.trap("Insufficient balance");
    };

    let newWallet : Wallet = {
      balance = currentBalance - amount;
      lastUpdated = currentTime;
    };

    wallets := principalMap.put(wallets, caller, newWallet);
  };

  public shared ({ caller }) func enterPracticeRace() : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #user))) {
      Debug.trap("Unauthorized: Only users can enter practice races");
    };
  };

  public query func getActivePlayerCount() : async Nat {
    var activePlayers = 0;
    for (race in textMap.vals(races)) {
      if (race.status == #inProgress) {
        activePlayers += race.players.size();
      };
    };
    activePlayers;
  };

  public query func isStripeConfigured() : async Bool {
    stripeConfiguration != null;
  };

  public shared ({ caller }) func setStripeConfiguration(config : Stripe.StripeConfiguration) : async () {
    if (not (AccessControl.hasPermission(accessControlState, caller, #admin))) {
      Debug.trap("Unauthorized: Only admins can set Stripe configuration");
    };
    stripeConfiguration := ?config;
  };

  func getStripeConfiguration() : Stripe.StripeConfiguration {
    switch (stripeConfiguration) {
      case null Debug.trap("Stripe needs to be first configured");
      case (?value) value;
    };
  };

  public func getStripeSessionStatus(sessionId : Text) : async Stripe.StripeSessionStatus {
    await Stripe.getSessionStatus(getStripeConfiguration(), sessionId, transform);
  };

  public shared ({ caller }) func createCheckoutSession(items : [Stripe.ShoppingItem], successUrl : Text, cancelUrl : Text) : async Text {
    await Stripe.createCheckoutSession(getStripeConfiguration(), caller, items, successUrl, cancelUrl, transform);
  };

  public query func transform(input : OutCall.TransformationInput) : async OutCall.TransformationOutput {
    OutCall.transform(input);
  };

type __CAFFEINE_STORAGE_RefillInformation = {
    proposed_top_up_amount: ?Nat;
};

type __CAFFEINE_STORAGE_RefillResult = {
    success: ?Bool;
    topped_up_amount: ?Nat;
};

    public shared (msg) func __CAFFEINE_STORAGE_refillCashier(refill_information: ?__CAFFEINE_STORAGE_RefillInformation) : async __CAFFEINE_STORAGE_RefillResult {
    let cashier = Principal.fromText("72ch2-fiaaa-aaaar-qbsvq-cai");
    
    assert (cashier == msg.caller);
    
    let current_balance = Cycles.balance();
    let reserved_cycles : Nat = 400_000_000_000;
    
    let current_free_cycles_count : Nat = Nat.sub(current_balance, reserved_cycles);
    
    let cycles_to_send : Nat = switch (refill_information) {
        case null { current_free_cycles_count };
        case (?info) {
            switch (info.proposed_top_up_amount) {
                case null { current_free_cycles_count };
                case (?proposed) { Nat.min(proposed, current_free_cycles_count) };
            }
        };
    };

    let target_canister = actor(Principal.toText(cashier)) : actor {
        account_top_up_v1 : ({ account : Principal }) -> async ();
    };
    
    let current_principal = Principal.fromActor(Main);
    
    await (with cycles = cycles_to_send) target_canister.account_top_up_v1({ account = current_principal });
    
    return {
        success = ?true;
        topped_up_amount = ?cycles_to_send;
    };
};
    public shared (msg) func __CAFFEINE_STORAGE_blobsToRemove() : async [Text] {
    await Registry.requireAuthorized(registry, msg.caller, "72ch2-fiaaa-aaaar-qbsvq-cai");
    
    Registry.getBlobsToRemove(registry);
};
    public shared (msg) func __CAFFEINE_STORAGE_blobsRemoved(hashes : [Text]) : async Nat {
    await Registry.requireAuthorized(registry, msg.caller, "72ch2-fiaaa-aaaar-qbsvq-cai");
    
    Registry.clearBlobsRemoved(registry, hashes);
};
    public shared (msg) func __CAFFEINE_STORAGE_updateGatewayPrincipals() : async () {
    await Registry.requireAuthorized(registry, msg.caller, "72ch2-fiaaa-aaaar-qbsvq-cai");
    await Registry.updateGatewayPrincipals(registry, "72ch2-fiaaa-aaaar-qbsvq-cai");
};
};
