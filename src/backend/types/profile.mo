import Common "common";

module {
  public type UserProfile = {
    userId : Common.UserId;
    username : Text;
    createdAt : Common.Timestamp;
  };

  public type LeaderboardEntry = {
    userId : Common.UserId;
    username : Text;
    wins : Nat;
    totalTokensWon : Common.TokenAmount;
  };
};
