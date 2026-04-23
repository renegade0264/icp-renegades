import Common "common";

module {
  public type RaceResult = {
    raceId     : Nat;
    marbleName : Text;
    finishTime : Float;
    position   : Nat;
    submittedAt : Common.Timestamp;
  };
};
