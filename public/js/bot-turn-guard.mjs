export function createBotTurnGuard() {
  let epoch = 0;
  let nextId = 0;
  let pending = null;
  let inFlight = null;
  const completedPositions = new Set();

  function schedule(position) {
    if (typeof position !== "string" || !position) return null;
    if (inFlight || completedPositions.has(position)) return null;
    if (pending?.position === position) return null;

    const ticket = Object.freeze({
      epoch,
      id: ++nextId,
      position
    });
    pending = ticket;
    return ticket;
  }

  function begin(ticket) {
    if (!ticket || ticket.epoch !== epoch || pending !== ticket || inFlight) return false;
    pending = null;
    inFlight = ticket;
    return true;
  }

  function isCurrent(ticket) {
    return Boolean(ticket && ticket.epoch === epoch && inFlight === ticket);
  }

  function complete(ticket) {
    if (!isCurrent(ticket)) return false;
    inFlight = null;
    completedPositions.add(ticket.position);
    return true;
  }

  function fail(ticket) {
    if (!isCurrent(ticket)) return false;
    inFlight = null;
    return true;
  }

  function cancel() {
    epoch += 1;
    pending = null;
    inFlight = null;
    completedPositions.clear();
  }

  return Object.freeze({ schedule, begin, isCurrent, complete, fail, cancel });
}
