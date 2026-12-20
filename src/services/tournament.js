"use strict";

/**
 * Build a round-robin schedule using the circle method.
 * Player IDs are treated as opaque strings so PostgreSQL BIGINT values
 * never lose precision in JavaScript.
 */
function createRoundRobinSchedule(playerIds) {
  if (!Array.isArray(playerIds)) {
    throw new TypeError("playerIds must be an array.");
  }

  const players = playerIds.map((id) => String(id));
  if (
    players.some((id) => !id || id === "null" || id === "undefined") ||
    new Set(players).size !== players.length
  ) {
    throw new TypeError("Player IDs must be unique and non-empty.");
  }

  if (players.length < 2) {
    return [];
  }

  const rotation = players.slice();
  if (rotation.length % 2 !== 0) {
    rotation.push(null);
  }

  const rounds = [];
  // Positive balance means a player has played more games as White.
  // Choose each pairing's colors to keep every player's overall balance
  // within one game instead of repeatedly giving the same players one color.
  const colorBalance = new Map(players.map((id) => [id, 0]));

  for (let roundNumber = 0; roundNumber < rotation.length - 1; roundNumber++) {
    const matches = [];

    for (let index = 0; index < rotation.length / 2; index++) {
      const first = rotation[index];
      const second = rotation[rotation.length - 1 - index];

      if (first === null || second === null) {
        continue;
      }

      const firstBalance = colorBalance.get(first);
      const secondBalance = colorBalance.get(second);
      const firstIsWhite = firstBalance === secondBalance
        ? (roundNumber + index) % 2 === 0
        : firstBalance < secondBalance;

      const whitePlayerId = firstIsWhite ? first : second;
      const blackPlayerId = firstIsWhite ? second : first;

      matches.push({ whitePlayerId, blackPlayerId });
      colorBalance.set(whitePlayerId, colorBalance.get(whitePlayerId) + 1);
      colorBalance.set(blackPlayerId, colorBalance.get(blackPlayerId) - 1);
    }

    rounds.push(matches);

    const last = rotation.pop();
    rotation.splice(1, 0, last);
  }

  return rounds;
}

/**
 * Knockout brackets currently support 2, 4 or 8 entrants. The schedule
 * contains only the opening round; later rounds are created transactionally
 * after all matches in the preceding round have a winner.
 */
function createKnockoutSchedule(playerIds) {
  if (!Array.isArray(playerIds)) {
    throw new TypeError("playerIds must be an array.");
  }
  const players = playerIds.map((id) => String(id));
  if (
    players.some((id) => !id || id === "null" || id === "undefined") ||
    new Set(players).size !== players.length
  ) {
    throw new TypeError("Player IDs must be unique and non-empty.");
  }
  if (![2, 4, 8].includes(players.length)) {
    throw new RangeError("Knockout tournaments require 2, 4 or 8 players.");
  }
  const matches = [];
  for (let index = 0; index < players.length; index += 2) {
    const whitePlayerId = index % 4 === 0 ? players[index] : players[index + 1];
    const blackPlayerId = index % 4 === 0 ? players[index + 1] : players[index];
    matches.push({ whitePlayerId, blackPlayerId });
  }
  return [matches];
}

module.exports = {
  createRoundRobinSchedule,
  createKnockoutSchedule
};
