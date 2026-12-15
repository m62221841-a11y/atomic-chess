
const crypto = require("crypto");

const ROOM_CODE_LENGTH = 8;

const ROOM_STATUSES = Object.freeze({
  WAITING: "waiting",
  PLAYING: "playing",
  FINISHED: "finished",
  CLOSED: "closed"
});

const ROOM_VISIBILITIES = Object.freeze({
  PUBLIC: "public",
  PRIVATE: "private"
});

const ALLOWED_TIME_CONTROLS = Object.freeze([
  "1+0",
  "2+1",
  "3+0",
  "3+2",
  "5+0",
  "5+3",
  "10+0",
  "10+5",
  "15+10",
  "30+0"
]);

function createRoomCode() {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

function normalizeRoomCode(code) {
  if (typeof code !== "string") {
    return null;
  }

  const normalized = code.trim().toUpperCase();

  return /^[A-F0-9]{6,8}$/.test(normalized)
    ? normalized
    : null;
}

function validateRoomSettings(settings = {}) {
  const visibility =
    settings.visibility === ROOM_VISIBILITIES.PUBLIC
      ? ROOM_VISIBILITIES.PUBLIC
      : ROOM_VISIBILITIES.PRIVATE;

  const timeControl = String(settings.timeControl || "10+0");

  if (!ALLOWED_TIME_CONTROLS.includes(timeControl)) {
    throw new Error("زمان مسابقه معتبر نیست.");
  }

  return {
    visibility,
    timeControl
  };
}

function getRoomInviteLink(code) {
  const normalized = normalizeRoomCode(code);

  if (!normalized) {
    throw new Error("کد اتاق معتبر نیست.");
  }

  const appUrl = process.env.APP_URL;

  if (!appUrl) {
    throw new Error("APP_URL تنظیم نشده است.");
  }

  return `${appUrl.replace(/\/+$/, "")}/?room=${normalized}`;
}

function getPlayerColor(room, userId) {
  if (!room || !userId) {
    return null;
  }

  if (String(room.white_player_id) === String(userId)) {
    return "white";
  }

  if (String(room.black_player_id) === String(userId)) {
    return "black";
  }

  return null;
}

function isRoomPlayer(room, userId) {
  return getPlayerColor(room, userId) !== null;
}

function getAvailableSeat(room) {
  if (!room) {
    return null;
  }

  if (!room.white_player_id) {
    return "white";
  }

  if (!room.black_player_id) {
    return "black";
  }

  return null;
}

function getRoomStatus(room) {
  if (!room) {
    throw new Error("اتاق پیدا نشد.");
  }

  if (room.status === ROOM_STATUSES.CLOSED) {
    return ROOM_STATUSES.CLOSED;
  }

  if (room.status === ROOM_STATUSES.FINISHED) {
    return ROOM_STATUSES.FINISHED;
  }

  if (room.white_player_id && room.black_player_id) {
    return ROOM_STATUSES.PLAYING;
  }

  return ROOM_STATUSES.WAITING;
}

function canJoinRoom(room, userId) {
  if (!room || !userId) {
    return false;
  }

  if (
    room.status === ROOM_STATUSES.CLOSED ||
    room.status === ROOM_STATUSES.FINISHED
  ) {
    return false;
  }

  if (isRoomPlayer(room, userId)) {
    return true;
  }

  return getAvailableSeat(room) !== null;
}

module.exports = {
  ROOM_CODE_LENGTH,
  ROOM_STATUSES,
  ROOM_VISIBILITIES,
  ALLOWED_TIME_CONTROLS,
  createRoomCode,
  normalizeRoomCode,
  validateRoomSettings,
  getRoomInviteLink,
  getPlayerColor,
  isRoomPlayer,
  getAvailableSeat,
  getRoomStatus,
  canJoinRoom
};
