// DRAWING THE LOCK SCREEN CARD
// Like a hazard placard: fixed order, a shape and words for every alert (never
// colour alone). The top and bottom stay clear for the iPhone clock and buttons.

var INK = "#12100B", YELLOW = "#FFC20E", RED = "#C4161C", WHITE = "#FFFFFF";

// view = { name, about, rows: [{ kind, symbol, title, names, note }], conditions, countLine, madeOn, bestBefore }
function drawCard(canvas, width, height, view, linkUrl) {
  canvas.width = width; canvas.height = height;
  var g = canvas.getContext("2d");
  var u = width / 1179;            // All sizes below are for a 1179 px wide screen.
  var margin = 60 * u, inner = width - 2 * margin;
  var homeButton = height / width < 2;
  var top = height * (homeButton ? 0.27 : 0.3), bottom = height * (homeButton ? 0.9 : 0.87);

  g.fillStyle = INK; g.fillRect(0, 0, width, height);
  g.textBaseline = "alphabetic";

  // Who this is
  write(g, view.name, margin, top + 58 * u, inner, 64 * u, 900, WHITE);
  write(g, view.about, margin, top + 108 * u, inner, 36 * u, 400, WHITE);
  var y = top + 138 * u;

  // QR code block sits at the bottom, so measure it first.
  var qr = linkUrl ? qrModules(linkUrl) : null;
  var cells = (qr ? qr.length : 69) + 8;                     // 4 quiet cells on each side
  var cell = Math.max(3, Math.floor(616 * u / cells));       // Whole pixels stay sharp
  var qrSize = cell * cells, qrTop = Math.round(bottom - qrSize), qrLeft = Math.round(margin);

  // Alerts share the space between the name and the QR code.
  var gap = 10 * u, conditionSpace = view.conditions.length ? 62 * u : 0;
  var rowHeight = Math.min(124 * u, (qrTop - 24 * u - conditionSpace - y) / view.rows.length - gap);
  view.rows.forEach(function (row) { drawRow(g, row, margin, y, inner, rowHeight, u); y += rowHeight + gap; });
  if (view.conditions.length) {
    writeNames(g, "Also: ", view.conditions, margin, y + 42 * u, inner, 36 * u, 700, WHITE);
  }

  // QR code
  g.fillStyle = WHITE; g.fillRect(qrLeft, qrTop, qrSize, qrSize);
  if (qr) {
    g.fillStyle = "#000000";
    qr.forEach(function (line, r) {
      line.forEach(function (dark, c) {
        if (dark) g.fillRect(qrLeft + (c + 4) * cell, qrTop + (r + 4) * cell, cell, cell);
      });
    });
  } else {
    write(g, "QR code appears", qrLeft + 40 * u, qrTop + qrSize / 2 - 10 * u, qrSize - 80 * u, 44 * u, 700, INK);
    write(g, "when you make the card", qrLeft + 40 * u, qrTop + qrSize / 2 + 44 * u, qrSize - 80 * u, 44 * u, 700, INK);
  }

  // Beside the QR code
  var x = qrLeft + qrSize + 34 * u, w = width - margin - x, t = qrTop + 44 * u;
  t = wrap(g, "Scan for the full list", x, t, w, 50 * u, 900, WHITE) + 22 * u;
  t = wrap(g, view.countLine, x, t, w, 36 * u, 700, WHITE) + 22 * u;
  wrap(g, "On file does not mean taken today.", x, t, w, 32 * u, 400, WHITE);
  var stamp = 150 * u, sy = qrTop + qrSize - stamp;
  g.strokeStyle = WHITE; g.lineWidth = 4 * u; g.strokeRect(x + 2 * u, sy, w - 4 * u, stamp - 2 * u);
  write(g, "Best before", x + 22 * u, sy + 54 * u, w - 44 * u, 36 * u, 700, WHITE);
  write(g, view.bestBefore, x + 22 * u, sy + 112 * u, w - 44 * u, 50 * u, 900, WHITE);
}

function drawRow(g, row, x, y, w, h, u) {
  var solid = row.kind !== "unknown";
  var ground = row.kind === "allergy" ? RED : YELLOW;
  var text = row.kind === "medication" ? INK : WHITE;
  if (solid) { g.fillStyle = ground; g.fillRect(x, y, w, h); }
  else { g.strokeStyle = WHITE; g.lineWidth = 4 * u; g.strokeRect(x + 2 * u, y + 2 * u, w - 4 * u, h - 4 * u); }
  drawSymbol(g, row.symbol, x + h / 2, y + h / 2, h * 0.32, text, solid ? ground : INK);
  var tx = x + h + 6 * u, tw = w - h - 26 * u;
  write(g, row.title, tx, y + h * 0.46, tw, h * 0.42, 900, text);
  if (row.names) writeNames(g, "", row.names, tx, y + h * 0.82, tw, h * 0.31, 700, text);
  else write(g, row.note, tx, y + h * 0.82, tw, h * 0.28, 700, text);
}

function drawSymbol(g, kind, cx, cy, r, colour, ground) {
  g.fillStyle = colour; g.beginPath();
  var mark = "";
  if (kind === "drop") {
    g.moveTo(cx, cy - r * 1.15);
    g.bezierCurveTo(cx + r * 0.5, cy - r * 0.4, cx + r * 0.85, cy, cx + r * 0.85, cy + r * 0.35);
    g.arc(cx, cy + r * 0.35, r * 0.85, 0, Math.PI);
    g.bezierCurveTo(cx - r * 0.85, cy, cx - r * 0.5, cy - r * 0.4, cx, cy - r * 1.15);
  } else if (kind === "down") {
    g.moveTo(cx - r * 0.38, cy - r); g.lineTo(cx + r * 0.38, cy - r); g.lineTo(cx + r * 0.38, cy);
    g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy); g.lineTo(cx - r * 0.38, cy);
  } else if (kind === "square") {
    g.rect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8); mark = "S";
  } else {
    g.moveTo(cx, cy - r * 1.25); g.lineTo(cx + r * 1.25, cy); g.lineTo(cx, cy + r * 1.25); g.lineTo(cx - r * 1.25, cy);
    mark = kind === "question" ? "?" : "!";
  }
  g.closePath(); g.fill();
  if (mark) {
    g.fillStyle = ground; g.textAlign = "center"; g.font = font(r * 1.5, 900);
    g.fillText(mark, cx, cy + r * 0.54); g.textAlign = "left";
  }
}

function font(size, weight) { return weight + " " + size + "px Overpass, 'Helvetica Neue', Arial, sans-serif"; }

// One line of text, made smaller if needed so it always fits whole.
function write(g, text, x, y, maxWidth, size, weight, colour) {
  g.fillStyle = colour; g.font = font(size, weight);
  var wide = g.measureText(text).width;
  if (wide > maxWidth) g.font = font(size * maxWidth / wide, weight);
  g.fillText(text, x, y);
}

// A list of names. Never cuts a name in half: it says how many are left out.
function writeNames(g, lead, names, x, y, maxWidth, size, weight, colour) {
  g.font = font(size, weight);
  for (var shown = names.length; shown > 0; shown--) {
    var left = names.length - shown;
    var text = lead + names.slice(0, shown).join(", ") + (left ? " + " + left + " more, scan" : "");
    if (g.measureText(text).width <= maxWidth || shown === 1) return write(g, text, x, y, maxWidth, size, weight, colour);
  }
}

function wrap(g, text, x, y, maxWidth, size, weight, colour) {
  g.fillStyle = colour; g.font = font(size, weight);
  var line = "";
  text.split(" ").forEach(function (word) {
    var next = line ? line + " " + word : word;
    if (line && g.measureText(next).width > maxWidth) { g.fillText(line, x, y); y += size * 1.2; line = word; }
    else line = next;
  });
  g.fillText(line, x, y);
  return y + size * 1.2;
}

// Returns rows of true/false from the QR library. Level M survives some glare.
function qrModules(text) {
  var made = new QRCode(document.createElement("div"), { text: text, correctLevel: QRCode.CorrectLevel.M })._oQRCode;
  var rows = [];
  for (var r = 0; r < made.moduleCount; r++) {
    rows.push([]);
    for (var c = 0; c < made.moduleCount; c++) rows[r].push(made.isDark(r, c));
  }
  return rows;
}
