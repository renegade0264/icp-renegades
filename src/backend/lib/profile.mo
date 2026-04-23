import Map "mo:core/Map";
import Common "../types/common";
import ProfileTypes "../types/profile";
import RaceTypes "../types/race";

module {
  public type ProfileStore = Map.Map<Common.UserId, ProfileTypes.UserProfile>;

  public func getProfile(
    store : ProfileStore,
    userId : Common.UserId,
  ) : ?ProfileTypes.UserProfile {
    store.get(userId);
  };

  public func saveProfile(
    store : ProfileStore,
    userId : Common.UserId,
    username : Text,
    now : Common.Timestamp,
  ) : () {
    let profile : ProfileTypes.UserProfile = {
      userId;
      username;
      createdAt = now;
    };
    store.add(userId, profile);
  };

  /// Always returns 100 RGD as a test balance for any connected principal.
  public func getTestBalance(_userId : Common.UserId) : Common.TokenAmount {
    100;
  };

  /// Build the weekly leaderboard by counting wins and total tokens won from completed races.
  /// Prize distribution: 60% to 1st, 20% to 2nd, 10% to 3rd.
  public func buildLeaderboard(
    profileStore : ProfileStore,
    raceStore : Map.Map<Common.RaceId, RaceTypes.Race>,
  ) : [ProfileTypes.LeaderboardEntry] {
    // Accumulate wins and tokens won per user
    let winMap = Map.empty<Common.UserId, Nat>();
    let tokensMap = Map.empty<Common.UserId, Common.TokenAmount>();

    for (race in raceStore.values()) {
      if (race.status == #completed) {
        let pool = race.wagerAmount * race.players.size();
        let firstPrize  = pool * 60 / 100;
        let secondPrize = pool * 20 / 100;
        let thirdPrize  = pool * 10 / 100;

        // Only consider finishers (those with a position)
        let finishers = race.players.filter(func(p : RaceTypes.RacePlayer) : Bool {
          p.finishPosition != null
        });

        // Award by finish position
        for (player in finishers.values()) {
          switch (player.finishPosition) {
            case null {};
            case (?pos) {
              let prize : Common.TokenAmount = if (pos == 1) {
                firstPrize
              } else if (pos == 2) {
                secondPrize
              } else if (pos == 3) {
                thirdPrize
              } else { 0 };

              if (pos == 1) {
                let wins = switch (winMap.get(player.userId)) {
                  case null { 0 };
                  case (?n) { n };
                };
                winMap.add(player.userId, wins + 1);
              };

              if (prize > 0) {
                let earned = switch (tokensMap.get(player.userId)) {
                  case null { 0 };
                  case (?n) { n };
                };
                tokensMap.add(player.userId, earned + prize);
              };
            };
          };
        };
      };
    };

    // Build leaderboard entries from win map
    var entries : [ProfileTypes.LeaderboardEntry] = [];
    for ((userId, wins) in winMap.entries()) {
      let username = switch (profileStore.get(userId)) {
        case null { "Anonymous" };
        case (?p) { p.username };
      };
      let totalTokensWon = switch (tokensMap.get(userId)) {
        case null { 0 };
        case (?t) { t };
      };
      let entry : ProfileTypes.LeaderboardEntry = { userId; username; wins; totalTokensWon };
      entries := entries.concat([entry]);
    };

    // Sort descending by wins, then by tokens won
    entries.sort(func(a : ProfileTypes.LeaderboardEntry, b : ProfileTypes.LeaderboardEntry) : { #less; #equal; #greater } {
      if (a.wins > b.wins) { #less }
      else if (a.wins < b.wins) { #greater }
      else if (a.totalTokensWon > b.totalTokensWon) { #less }
      else if (a.totalTokensWon < b.totalTokensWon) { #greater }
      else { #equal };
    });
  };
};
