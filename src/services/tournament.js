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

  for (let roundNumber = 0; roundNumber < rotation.length - 1; roundNumber++) {
    const matches = [];

    for (let index = 0; index < rotation.length / 2; index++) {
      const first = rotation[index];
      const second = rotation[rotation.length - 1 - index];

      if (first === null || second === null) {
        continue;
      }

      const swapColors = (roundNumber + index) % 2 === 1;
      matches.push({
        whitePlayerId: swapColors ? second : first,
        blackPlayerId: swapColors ? first : second
      });
    }

    rounds.push(matches);

    const last = rotation.pop();
    rotation.splice(1, 0, last);
  }

  return rounds;
}

module.exports = {
  createRoundRobinSchedule
};
