import Time "mo:core/Time";
import Common "../types/common";
import ProfileTypes "../types/profile";
import ProfileLib "../lib/profile";
import RaceLib "../lib/race";

mixin (
  profiles : ProfileLib.ProfileStore,
  races : RaceLib.RaceStore,
) {

  public query ({ caller }) func getCallerUserProfile() : async ?ProfileTypes.UserProfile {
    ProfileLib.getProfile(profiles, caller);
  };

  public shared ({ caller }) func saveCallerUserProfile(username : Text) : async () {
    ProfileLib.saveProfile(profiles, caller, username, Time.now());
  };

  public query func getWeeklyLeaderboard() : async [ProfileTypes.LeaderboardEntry] {
    ProfileLib.buildLeaderboard(profiles, races);
  };

  /// Always returns 100 RGD test balance for any connected principal.
  public query ({ caller }) func getTestBalance() : async Common.TokenAmount {
    ProfileLib.getTestBalance(caller);
  };
};
