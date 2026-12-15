import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js";

window.Chess = Chess;

const script = document.createElement("script");
script.src = "/js/ai.js";
script.defer = true;
document.head.appendChild(script);
