import Time "mo:core/Time";
import RaceTypes "../types/race";
import RaceLib  "../lib/race";

mixin (results : RaceLib.ResultsByRace) {

  public shared func submitRaceResult(
    raceId     : Nat,
    marbleName : Text,
    finishTime : Float,
    position   : Nat,
  ) : async () {
    RaceLib.submitResult(results, raceId, marbleName, finishTime, position, Time.now());
  };

  public query func getRaceResults(raceId : Nat) : async [RaceTypes.RaceResult] {
    RaceLib.getResults(results, raceId);
  };

  public query func getTopTimes() : async [RaceTypes.RaceResult] {
    RaceLib.getTopTimes(results);
  };
};
