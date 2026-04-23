import List  "mo:core/List";
import Map   "mo:core/Map";
import RaceTypes "../types/race";

module {
  // Map from raceId -> list of results for that race
  public type ResultsByRace = Map.Map<Nat, List.List<RaceTypes.RaceResult>>;

  // Submit a single marble result for a race
  public func submitResult(
    store      : ResultsByRace,
    raceId     : Nat,
    marbleName : Text,
    finishTime : Float,
    position   : Nat,
    now        : Int,
  ) : () {
    let result : RaceTypes.RaceResult = {
      raceId;
      marbleName;
      finishTime;
      position;
      submittedAt = now;
    };

    let existing = switch (store.get(raceId)) {
      case (?lst) lst;
      case null   List.empty<RaceTypes.RaceResult>();
    };
    existing.add(result);
    store.add(raceId, existing);
  };

  // Return all results for a given race
  public func getResults(store : ResultsByRace, raceId : Nat) : [RaceTypes.RaceResult] {
    switch (store.get(raceId)) {
      case (?lst) lst.toArray();
      case null   [];
    };
  };

  // Return top 10 fastest finish times across all races (ascending by finishTime)
  public func getTopTimes(store : ResultsByRace) : [RaceTypes.RaceResult] {
    // Collect all results from all races
    var all = List.empty<RaceTypes.RaceResult>();
    for ((_, lst) in store.entries()) {
      lst.forEach(func(r : RaceTypes.RaceResult) { all.add(r) });
    };

    let sorted = all.sort(func(a : RaceTypes.RaceResult, b : RaceTypes.RaceResult) : { #less; #equal; #greater } {
      if (a.finishTime < b.finishTime) #less
      else if (a.finishTime > b.finishTime) #greater
      else #equal;
    });

    // Take first 10
    sorted.values().take(10).toArray();
  };
};
