// =============================================================================
// SATRANÇ MOTORU — Normal + Anti-Chess modları
// Her iki mod için de aynı motor; mod parametresi geçirilerek davranış değişir.
//
// ANTİ-CHESS KURALLARI:
//   - Yeme ZORUNLU: yiyebileceğin hamle varsa, yemek zorundasın
//   - Şah kontrolü YOK: şah normal taş gibi yenir
//   - Rok YOK (şah özel değil)
//   - Piyon terfii: rastgele değil, oyuncu istediğini seçer
//     (burada basitlik için Vezir yapıyoruz)
//   - KAZANMA KOŞULU: tüm taşlarını kaybetmek VEYA hamle kalmamak
// =============================================================================

const START_BOARD = [
  ["bR","bN","bB","bQ","bK","bB","bN","bR"],
  ["bP","bP","bP","bP","bP","bP","bP","bP"],
  [null,null,null,null,null,null,null,null],
  [null,null,null,null,null,null,null,null],
  [null,null,null,null,null,null,null,null],
  [null,null,null,null,null,null,null,null],
  ["wP","wP","wP","wP","wP","wP","wP","wP"],
  ["wR","wN","wB","wQ","wK","wB","wN","wR"],
];

function deepCopy(board) { return board.map(row => [...row]); }
function pieceColor(p)   { return p ? p[0] : null; }
function pieceKind(p)    { return p ? p[1] : null; }
function enemy(c)        { return c === "w" ? "b" : "w"; }
function inBounds(r,c)   { return r>=0&&r<8&&c>=0&&c<8; }

// ── Ham saldırı kareleri (şah/rok döngü önlemi için) ─────────────────────────
function rawAttacks(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const col = piece[0], kind = piece[1];
  const moves = [];

  function slide(dr,dc) {
    let nr=r+dr, nc=c+dc;
    while (inBounds(nr,nc)) {
      const t=board[nr][nc];
      if (!t) { moves.push([nr,nc]); }
      else if (pieceColor(t)===enemy(col)) { moves.push([nr,nc]); break; }
      else break;
      nr+=dr; nc+=dc;
    }
  }

  if (kind==="P") {
    const d=col==="w"?-1:1;
    for (const dc of [-1,1]) if (inBounds(r+d,c+dc)) moves.push([r+d,c+dc]);
  } else if (kind==="N") {
    for (const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]])
      if (inBounds(r+dr,c+dc)) moves.push([r+dr,c+dc]);
  } else if (kind==="B"||kind==="Q") {
    for (const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) slide(dr,dc);
  }
  if (kind==="R"||kind==="Q") {
    for (const [dr,dc] of [[-1,0],[1,0],[0,-1],[0,1]]) slide(dr,dc);
  } else if (kind==="K") {
    for (const [dr,dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]])
      if (inBounds(r+dr,c+dc)) moves.push([r+dr,c+dc]);
  }
  return moves;
}

function findKing(board, color) {
  for (let r=0;r<8;r++)
    for (let c=0;c<8;c++)
      if (board[r][c]===color+"K") return [r,c];
  return null;
}

function isInCheck(board, color) {
  const king = findKing(board, color);
  if (!king) return false;
  const [kr,kc] = king;
  const en = enemy(color);
  for (let r=0;r<8;r++)
    for (let c=0;c<8;c++)
      if (pieceColor(board[r][c])===en)
        if (rawAttacks(board,r,c).some(([nr,nc])=>nr===kr&&nc===kc))
          return true;
  return false;
}

function squareAttacked(board,r,c,byColor) {
  const en=enemy(byColor);
  for (let er=0;er<8;er++)
    for (let ec=0;ec<8;ec++)
      if (pieceColor(board[er][ec])===en)
        if (rawAttacks(board,er,ec).some(([nr,nc])=>nr===r&&nc===c))
          return true;
  return false;
}

// ── Hamle uygulama (her iki mod için ortak) ───────────────────────────────────
function applyMove(board, r, c, nr, nc, enPassant) {
  const piece=board[r][c], col=piece[0], kind=piece[1];

  // En passant
  if (kind==="P"&&nc!==c&&!board[nr][nc]) board[r][nc]=null;

  // Rok (sadece normal modda kullanılır)
  if (kind==="K"&&Math.abs(nc-c)===2) {
    if (nc===6) { board[r][5]=board[r][7]; board[r][7]=null; }
    if (nc===2) { board[r][3]=board[r][0]; board[r][0]=null; }
  }

  board[nr][nc]=piece;
  board[r][c]=null;

  // Piyon terfii → Vezir
  if (kind==="P") {
    if ((col==="w"&&nr===0)||(col==="b"&&nr===7))
      board[nr][nc]=col+"Q";
  }
}

// ── NORMAL MOD: Ham hamleler ──────────────────────────────────────────────────
function rawMoves(board, r, c, castling, enPassant) {
  const piece=board[r][c];
  if (!piece) return [];
  const col=piece[0], kind=piece[1];
  const moves=[];

  function add(nr,nc) {
    if (!inBounds(nr,nc)) return;
    const t=board[nr][nc];
    if (!t||pieceColor(t)===enemy(col)) moves.push([nr,nc]);
  }
  function slide(dr,dc) {
    let nr=r+dr, nc=c+dc;
    while (inBounds(nr,nc)) {
      const t=board[nr][nc];
      if (!t) { moves.push([nr,nc]); }
      else if (pieceColor(t)===enemy(col)) { moves.push([nr,nc]); break; }
      else break;
      nr+=dr; nc+=dc;
    }
  }

  if (kind==="P") {
    const d=col==="w"?-1:1;
    if (inBounds(r+d,c)&&!board[r+d][c]) {
      moves.push([r+d,c]);
      const sr=col==="w"?6:1;
      if (r===sr&&!board[r+2*d][c]) moves.push([r+2*d,c]);
    }
    for (const dc of [-1,1]) {
      if (!inBounds(r+d,c+dc)) continue;
      const t=board[r+d][c+dc];
      if (t&&pieceColor(t)===enemy(col)) moves.push([r+d,c+dc]);
      if (enPassant&&enPassant[0]===r+d&&enPassant[1]===c+dc) moves.push([r+d,c+dc]);
    }
  } else if (kind==="N") {
    for (const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]])
      add(r+dr,c+dc);
  } else if (kind==="B") {
    for (const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) slide(dr,dc);
  } else if (kind==="R") {
    for (const [dr,dc] of [[-1,0],[1,0],[0,-1],[0,1]]) slide(dr,dc);
  } else if (kind==="Q") {
    for (const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]) slide(dr,dc);
  } else if (kind==="K") {
    for (const [dr,dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) add(r+dr,c+dc);
    // Rok
    if (!isInCheck(board,col)) {
      const kr=col==="w"?"wK":"bK", qr=col==="w"?"wQR":"bQR";
      if (castling[kr]&&!board[r][5]&&!board[r][6]&&
          !squareAttacked(board,r,5,col)&&!squareAttacked(board,r,6,col))
        moves.push([r,6]);
      if (castling[qr]&&!board[r][1]&&!board[r][2]&&!board[r][3]&&
          !squareAttacked(board,r,3,col)&&!squareAttacked(board,r,2,col))
        moves.push([r,2]);
    }
  }
  return moves;
}

// ── NORMAL MOD: Yasal hamleler (şah açıkta kalıyorsa ele) ────────────────────
function legalMoves(board, r, c, castling, enPassant) {
  const piece=board[r][c];
  if (!piece) return [];
  const col=piece[0];
  const raw=rawMoves(board,r,c,castling,enPassant);
  return raw.filter(([nr,nc]) => {
    const tmp=deepCopy(board);
    applyMove(tmp,r,c,nr,nc,enPassant);
    return !isInCheck(tmp,col);
  });
}

// ── ANTİ-CHESS MOD: Ham hamleler (rok yok, şah kontrolü yok) ─────────────────
function antiRawMoves(board, r, c, enPassant) {
  const piece=board[r][c];
  if (!piece) return [];
  const col=piece[0], kind=piece[1];
  const moves=[];

  function add(nr,nc) {
    if (!inBounds(nr,nc)) return;
    const t=board[nr][nc];
    if (!t||pieceColor(t)===enemy(col)) moves.push([nr,nc]);
  }
  function slide(dr,dc) {
    let nr=r+dr, nc=c+dc;
    while (inBounds(nr,nc)) {
      const t=board[nr][nc];
      if (!t) { moves.push([nr,nc]); }
      else if (pieceColor(t)===enemy(col)) { moves.push([nr,nc]); break; }
      else break;
      nr+=dr; nc+=dc;
    }
  }

  if (kind==="P") {
    const d=col==="w"?-1:1;
    if (inBounds(r+d,c)&&!board[r+d][c]) {
      moves.push([r+d,c]);
      const sr=col==="w"?6:1;
      if (r===sr&&!board[r+2*d][c]) moves.push([r+2*d,c]);
    }
    for (const dc of [-1,1]) {
      if (!inBounds(r+d,c+dc)) continue;
      const t=board[r+d][c+dc];
      if (t&&pieceColor(t)===enemy(col)) moves.push([r+d,c+dc]);
      if (enPassant&&enPassant[0]===r+d&&enPassant[1]===c+dc) moves.push([r+d,c+dc]);
    }
  } else if (kind==="N") {
    for (const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]])
      add(r+dr,c+dc);
  } else if (kind==="B") {
    for (const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) slide(dr,dc);
  } else if (kind==="R") {
    for (const [dr,dc] of [[-1,0],[1,0],[0,-1],[0,1]]) slide(dr,dc);
  } else if (kind==="Q") {
    for (const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]) slide(dr,dc);
  } else if (kind==="K") {
    // Anti-chess: şah da normal taş gibi sadece 1 adım (rok yok)
    for (const [dr,dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]])
      add(r+dr,c+dc);
  }
  return moves;
}

// ── ANTİ-CHESS MOD: Yasal hamleler ───────────────────────────────────────────
// Kural: Yiyebiliyorsan YEMEK ZORUNDASIN.
// Yeme hamlesi varsa, yeme hamlesi olmayan hamleler yasadışı sayılır.
function antiLegalMoves(board, r, c, enPassant) {
  const piece=board[r][c];
  if (!piece) return [];
  const col=piece[0];

  // Önce bu taşın tüm hamlelerini al
  const raw=antiRawMoves(board,r,c,enPassant);

  // Bu taşın yeme hamleleri
  const captures=raw.filter(([nr,nc])=>board[nr][nc]!==null);

  // Tüm taşlar için: herhangi bir yeme hamlesi var mı?
  let anyCapture=false;
  for (let er=0;er<8;er++) {
    for (let ec=0;ec<8;ec++) {
      if (pieceColor(board[er][ec])!==col) continue;
      const m=antiRawMoves(board,er,ec,enPassant);
      if (m.some(([nr,nc])=>board[nr][nc]!==null)) { anyCapture=true; break; }
    }
    if (anyCapture) break;
  }

  // Eğer herhangi bir yeme hamlesi varsa → sadece yeme hamleleri geçerli
  if (anyCapture) return captures;
  return raw;
}

// ── Renk için tüm yasal hamleleri say ────────────────────────────────────────
function hasAnyLegalMove(board, color, castling, enPassant, mode="normal") {
  for (let r=0;r<8;r++)
    for (let c=0;c<8;c++)
      if (pieceColor(board[r][c])===color) {
        const m = mode==="anti"
          ? antiLegalMoves(board,r,c,enPassant)
          : legalMoves(board,r,c,castling,enPassant);
        if (m.length>0) return true;
      }
  return false;
}

// ── Rengin kalan taş sayısı ───────────────────────────────────────────────────
function countPieces(board, color) {
  let n=0;
  for (let r=0;r<8;r++)
    for (let c=0;c<8;c++)
      if (pieceColor(board[r][c])===color) n++;
  return n;
}

// ── Oyun durumu hesapla ───────────────────────────────────────────────────────
// Normal: "playing" | "check" | "checkmate" | "stalemate"
// Anti:   "playing" | "anti_win" | "anti_stalemate"
function getGameStatus(board, turn, castling, enPassant, mode="normal") {
  if (mode==="anti") {
    // Anti-chess kazanma: tüm taşlarını kaybettin mi?
    if (countPieces(board,turn)===0) return "anti_win";  // Önceki tur kazanan bunu tetikler
    // Hamle kalmadı → kazanır (kural: hamle kalmamak da kazanç)
    const hasMoves=hasAnyLegalMove(board,turn,castling,enPassant,"anti");
    if (!hasMoves) return "anti_win";
    return "playing";
  }

  // Normal mod
  const inCheck  = isInCheck(board,turn);
  const hasMoves = hasAnyLegalMove(board,turn,castling,enPassant,"normal");
  if (!hasMoves) return inCheck?"checkmate":"stalemate";
  if (inCheck)   return "check";
  return "playing";
}

if (typeof module!=="undefined") {
  module.exports = {
    START_BOARD, deepCopy, pieceColor, enemy, inBounds,
    rawMoves, legalMoves, antiLegalMoves, applyMove,
    isInCheck, findKing, hasAnyLegalMove, getGameStatus, countPieces,
  };
}
