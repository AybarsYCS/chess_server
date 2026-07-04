// =============================================================================
// SATRANÇ SUNUCUSU — Normal + Anti-Chess modları
// =============================================================================

const express = require("express");
const http    = require("http");
const { Server } = require("socket.io");
const cors    = require("cors");

const {
  START_BOARD, deepCopy, pieceColor, enemy,
  legalMoves, antiLegalMoves, applyMove,
  isInCheck, getGameStatus, countPieces,
} = require("./chess.js");

const app    = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: "*", methods: ["GET","POST"] }
});

app.use(cors());
app.get("/", (req,res) => res.send("Satranç sunucusu çalışıyor ✓"));

// =============================================================================
// ODA YÖNETİMİ
// =============================================================================

const rooms = {};

function createGameState(mode="normal") {
  return {
    board:     deepCopy(START_BOARD),
    turn:      "w",
    castling:  { wK:true, wQR:true, bK:true, bQR:true },
    enPassant: null,
    lastMove:  null,
    status:    "playing",
    players:   {},
    moveCount: 0,
    mode,          // "normal" | "anti"
  };
}

function randomRoomId() {
  return Math.random().toString(36).substring(2,8).toUpperCase();
}

function broadcastState(roomId) {
  const g=rooms[roomId];
  if (!g) return;
  io.to(roomId).emit("gameState", {
    board:       g.board,
    turn:        g.turn,
    castling:    g.castling,
    enPassant:   g.enPassant,
    lastMove:    g.lastMove,
    status:      g.status,
    moveCount:   g.moveCount,
    mode:        g.mode,
    playerCount: Object.keys(g.players).length,
  });
}

// Hile önlemi: sunucuda hamle geçerliliğini kontrol et
function getServerLegalMoves(g, r, c) {
  if (g.mode==="anti") {
    return antiLegalMoves(g.board, r, c, g.enPassant);
  }
  return legalMoves(g.board, r, c, g.castling, g.enPassant);
}

// =============================================================================
// SOCKET OLAYLARI
// =============================================================================

io.on("connection", (socket) => {
  console.log(`Bağlantı: ${socket.id}`);

  // ── Oda Oluştur ─────────────────────────────────────────────────────────
  // mode: "normal" | "anti"
  socket.on("createRoom", ({ mode="normal" } = {}) => {
    const roomId = randomRoomId();
    rooms[roomId] = createGameState(mode);
    rooms[roomId].players[socket.id] = "w";

    socket.join(roomId);
    socket.emit("roomCreated", { roomId, color:"w", mode });
    console.log(`Oda oluşturuldu: ${roomId} (${mode})`);
  });

  // ── Odaya Katıl ─────────────────────────────────────────────────────────
  socket.on("joinRoom", ({ roomId }) => {
    const g = rooms[roomId];
    if (!g) { socket.emit("error", { message:"Oda bulunamadı." }); return; }
    if (Object.keys(g.players).length>=2) { socket.emit("error",{message:"Oda dolu."}); return; }

    g.players[socket.id] = "b";
    socket.join(roomId);
    socket.emit("roomJoined", { roomId, color:"b", mode:g.mode });

    broadcastState(roomId);
    const modeLabel = g.mode==="anti" ? "Anti-Chess" : "Normal Satranç";
    io.to(roomId).emit("gameStart", {
      message:`İki oyuncu hazır! ${modeLabel} — Beyaz başlıyor.`,
    });
  });

  // ── Hamle Yap ───────────────────────────────────────────────────────────
  socket.on("makeMove", ({ roomId, from, to }) => {
    const g = rooms[roomId];
    if (!g) return;

    const playerColor = g.players[socket.id];
    if (playerColor!==g.turn) {
      socket.emit("error",{message:"Sıra sizde değil."}); return;
    }

    const [fr,fc]=from, [tr,tc]=to;
    const legal   = getServerLegalMoves(g, fr, fc);
    const isLegal = legal.some(([nr,nc])=>nr===tr&&nc===tc);

    if (!isLegal) {
      socket.emit("error",{message:"Geçersiz hamle."}); return;
    }

    const piece=g.board[fr][fc];
    const kind=piece[1], col=piece[0];

    // En passant güncelle
    if (kind==="P"&&Math.abs(tr-fr)===2) {
      const d=col==="w"?-1:1;
      g.enPassant=[fr+d,fc];
    } else {
      g.enPassant=null;
    }

    // Rok hakları (normal modda)
    if (g.mode==="normal") {
      if (kind==="K") {
        if (col==="w") { g.castling.wK=false; g.castling.wQR=false; }
        else           { g.castling.bK=false; g.castling.bQR=false; }
      }
      if (kind==="R") {
        if (fr===7&&fc===7) g.castling.wK =false;
        if (fr===7&&fc===0) g.castling.wQR=false;
        if (fr===0&&fc===7) g.castling.bK =false;
        if (fr===0&&fc===0) g.castling.bQR=false;
      }
    }

    // Anti-chess: yeme hamlesinde yenen taşı kaydet (kazanma kontrolü için)
    const capturedPiece = g.board[tr][tc];

    applyMove(g.board, fr, fc, tr, tc, g.enPassant);
    g.lastMove  = { from, to };
    g.turn      = enemy(col);
    g.moveCount += 1;

    // Anti-chess özel: yiyen taraf kontrol (tüm taşlar bitti mi?)
    if (g.mode==="anti" && capturedPiece) {
      // Yenen tarafın taşı kaldı mı?
      if (countPieces(g.board, col)===0) {
        // Yiyen taraf (col) tüm taşlarını kaybetti mi? Hayır — yenen taraf kaybetti
        // Aslında: yenen taraf (col) kazandı mı? Anti'de taşlarını kaybeden KAZANIR
        // col = hamleyi yapan → rakibin taşını yedi → col'un taşları azalmadı
        // Ama: col'un taşları SIFIRA düştüyse col kazanır
        // Bu satır: col'un taşı sıfırsa col kazanır
        g.status="anti_win";
        broadcastState(roomId);
        io.to(roomId).emit("gameOver",{ status:"anti_win", winner:col });
        return;
      }
    }

    g.status = getGameStatus(g.board, g.turn, g.castling, g.enPassant, g.mode);
    broadcastState(roomId);

    // Oyun bitti mi?
    if (g.mode==="normal") {
      if (g.status==="checkmate"||g.status==="stalemate") {
        io.to(roomId).emit("gameOver",{
          status: g.status,
          winner: g.status==="checkmate" ? enemy(g.turn) : null,
        });
      }
    } else {
      // Anti-chess: sıradaki oyuncunun taşı sıfırsa veya hamlesi yoksa kazandı
      if (g.status==="anti_win") {
        io.to(roomId).emit("gameOver",{ status:"anti_win", winner:g.turn===enemy(col)?col:g.turn });
      }
    }
  });

  // ── Yeniden Başlat ──────────────────────────────────────────────────────
  socket.on("restartGame", ({ roomId, mode }) => {
    const g=rooms[roomId];
    if (!g) return;

    const players=Object.entries(g.players);
    const newMode = mode || g.mode;   // Mod değiştirilebilir veya aynı kalır
    const newG=createGameState(newMode);
    newG.players={};
    players.forEach(([id,color])=>{ newG.players[id]=enemy(color); });
    rooms[roomId]=newG;

    broadcastState(roomId);
    const modeLabel=newMode==="anti"?"Anti-Chess":"Normal Satranç";
    io.to(roomId).emit("gameRestart",{ message:`Yeni oyun! ${modeLabel}. Renkler değişti.`, mode:newMode });
  });

  // ── Bağlantı Kesildi ────────────────────────────────────────────────────
  socket.on("disconnect", () => {
    for (const [roomId,g] of Object.entries(rooms)) {
      if (g.players[socket.id]) {
        delete g.players[socket.id];
        io.to(roomId).emit("playerLeft",{ message:"Rakip bağlantısı kesildi." });
        if (Object.keys(g.players).length===0) {
          delete rooms[roomId];
          console.log(`Oda silindi: ${roomId}`);
        }
        break;
      }
    }
  });
});

const PORT=process.env.PORT||3001;
server.listen(PORT,()=>console.log(`Satranç sunucusu port ${PORT}'de çalışıyor`));
