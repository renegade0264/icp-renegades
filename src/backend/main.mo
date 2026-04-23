import Map       "mo:core/Map";
import List      "mo:core/List";
import RaceTypes "types/race";
import RaceApi   "mixins/race-api";



actor {
  let raceResults : Map.Map<Nat, List.List<RaceTypes.RaceResult>> =
    Map.empty<Nat, List.List<RaceTypes.RaceResult>>();

  include RaceApi(raceResults);
};
