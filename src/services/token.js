"use strict";

const crypto = require("crypto");

function createToken() {
  return crypto.randomBytes(32).toString("hex");
}

function hashToken(token) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) {
    throw new TypeError("Invalid token.");
  }

  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

module.exports = {
  createToken,
  hashToken
};
