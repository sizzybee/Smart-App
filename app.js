// THE PAGE: sign-in result, choices, and buttons.

var record = null, link = null, cardFile = null;
var hidden = {};            // Allergy and alert ids the patient switched off
var chosenConditions = [];
var showName = true;
var SAVED = "rescue-card-link";
function el(id) { return document.getElementById(id); }

var PHONES = [
  ["1206x2622", "iPhone 16 Pro, 17, 17 Pro"], ["1179x2556", "iPhone 14 Pro, 15, 15 Pro, 16"],
  ["1320x2868", "iPhone 16 Pro Max, 17 Pro Max"], ["1290x2796", "iPhone 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus"],
  ["1260x2736", "iPhone Air"], ["1170x2532", "iPhone 12, 13, 14, 16e"], ["1284x2778", "iPhone 12 or 13 Pro Max, 14 Plus"],
  ["1080x2340", "iPhone 12 mini, 13 mini"], ["1125x2436", "iPhone X, XS, 11 Pro"],
  ["828x1792", "iPhone XR, 11"], ["750x1334", "iPhone SE (2nd or 3rd generation)"]
];

// COMPLETING AUTHORIZATION
// After approval the server returns here with a short-lived code in the
// address. ready() swaps that code (with the PKCE verifier) for an access
// token, then gives us a client that adds the token to every FHIR request.
var query = new URLSearchParams(location.search);
var cameBack = query.has("code") || query.has("error");
if (cameBack) { el("signed-out").hidden = true; el("loading").hidden = false; }

FHIR.oauth2.ready()
  .then(function (client) {
    el("signed-out").hidden = true; el("loading").hidden = false;
    if (!client.patient.id) throw new Error("The server did not say which patient this is.");
    return loadRecord(client);
  })
  .then(function (data) { record = data; return start(); })
  .catch(function (error) {
    el("loading").hidden = true;
    if (!record && !cameBack && !/patient|HTTP|\d{3}/i.test(error.message || "")) { el("signed-out").hidden = false; return; }
    el("signed-out").hidden = true; el("error").hidden = false;
    el("error-text").textContent = error.message || String(error);
  });

async function start() {
  // The card is drawn on a canvas, so its font has to be ready first.
  await Promise.all([400, 700, 900].map(function (w) { return document.fonts.load(w + " 40px Overpass"); })).catch(function () {});
  el("loading").hidden = true; el("app").hidden = false; el("sign-out").hidden = false;
  fillPhones(); fillChoices(); fillRecord(); showActive(savedLink(), false);
  await redraw();
}

function choice(parent, label, detail, checked, onChange) {
  var box = document.createElement("label"); box.className = "choice";
  var input = document.createElement("input"); input.type = "checkbox"; input.checked = checked;
  var text = document.createElement("span"); text.textContent = label;
  if (detail) { var small = document.createElement("small"); small.textContent = detail; text.appendChild(small); }
  box.append(input, text); parent.appendChild(box);
  input.addEventListener("change", function () { onChange(input.checked, input); redraw(); });
}

function say(parent, text, className) {
  var p = document.createElement("p"); p.textContent = text; p.className = className || "quiet"; parent.appendChild(p);
}

function stateMessage(part, what) {
  if (part.state === "failed") return "Your " + what + " could not be loaded. This does not mean you have none. Sign in again to retry.";
  if (part.state === "notGranted") return "Permission to read your " + what + " was not given, so the card marks them as unknown.";
  return "";
}

function fillChoices() {
  var a = record.allergies, m = record.medications, c = record.conditions;
  choice(el("who"), "Show my name", "Helps responders match the card to you", true, function (on) { showName = on; });

  if (a.conflict) say(el("warnings"), "Your record says “no known allergies” and also lists an allergy. The card shows the allergy. Ask your clinic to correct the record.", "note");
  [[a, "allergies"], [m, "medications"], [c, "conditions"]].forEach(function (p) {
    if (stateMessage(p[0], p[1])) say(el("warnings"), stateMessage(p[0], p[1]), "error");
    if (p[0].more) say(el("warnings"), "Your record has more " + p[1] + " than this app loads, so the list may be incomplete.", "note");
  });

  a.current.forEach(function (i) {
    choice(el("allergies"), i.name, i.high ? "Recorded as high risk" : i.low ? "Recorded as low risk" : "Risk level not recorded", true, function (on) { hidden[i.id] = !on; });
  });
  if (!a.current.length && a.state === "ok") {
    say(el("allergies"), a.noneKnown.length ? "Your record says: " + names(a.noneKnown).join(", ") + "." : "No allergy information is recorded. The card says “unknown”, not “none”.");
  }
  m.alerts.forEach(function (alert) {
    choice(el("alerts"), sentence(alert.group.alert) + ": " + names(alert.items).join(", "), alert.group.why, true, function (on) { hidden[alert.group.id] = !on; });
  });
  if (m.state === "ok" && !m.alerts.length) say(el("alerts"), "None of your medications match an alert group. That does not make them unimportant, so the card points to the full list.");
  c.current.forEach(function (i) {
    choice(el("conditions"), i.name, "", false, function (on, input) {
      if (on && chosenConditions.length >= 3) { input.checked = false; return; }
      chosenConditions = on ? chosenConditions.concat(i.name) : chosenConditions.filter(function (n) { return n !== i.name; });
    });
  });
  if (c.state === "ok" && !c.current.length) say(el("conditions"), "No current conditions are recorded.");
}

function names(items) { return items.map(function (i) { return i.name; }); }
function sentence(text) { return text.charAt(0) + text.slice(1).toLowerCase(); }
function longDate(date) { return date.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }); }

// Turns the record and the patient's choices into what the card says.
function cardView() {
  var a = record.allergies, m = record.medications, rows = [];
  var shown = a.current.filter(function (i) { return !hidden[i.id]; });
  function unknown(title, note) { return { kind: "unknown", symbol: "question", title: title, note: note }; }

  if (shown.length) {
    rows.push({ kind: "allergy", symbol: "warning", title: shown[0].high ? "HIGH-RISK ALLERGY" : "ALLERGY", names: shown.map(function (i) {
      return i.name + (shown[0].high && !i.high ? (i.low ? " (low risk)" : " (risk not rated)") : "");
    }) });
  } else if (a.current.length) rows.push(unknown("ALLERGIES HIDDEN", "Scan for the full list"));
  else if (a.state !== "ok") rows.push(unknown("ALLERGIES UNKNOWN", "Could not be checked"));
  else if (a.noneKnown.length) rows.push({ kind: "unknown", symbol: "warning", title: names(a.noneKnown)[0].toUpperCase(), note: "As recorded by the hospital" });
  else rows.push(unknown("ALLERGIES UNKNOWN", "Nothing recorded. This does not mean none."));

  m.alerts.filter(function (x) { return !hidden[x.group.id]; }).forEach(function (x) {
    rows.push({ kind: "medication", symbol: x.group.symbol, title: x.group.alert, names: names(x.items) });
  });
  if (m.state !== "ok") rows.push(unknown("MEDICATIONS UNKNOWN", "Could not be checked"));

  var someHidden = m.alerts.some(function (x) { return hidden[x.group.id]; }) || (shown.length && shown.length < a.current.length);
  var count = m.current.length;
  var countLine = m.state !== "ok" ? "Medications could not be checked"
    : count ? (m.more ? "At least " : "") + count + " active prescription" + (count === 1 ? "" : "s") + " on file" : "No active prescriptions on file";
  if (someHidden) countLine += ". Some alerts are hidden.";

  var p = record.patient;
  var about = [p.birthDate ? "Born " + p.birthDate.slice(0, 4) : "", p.gender || "", "checked " + longDate(new Date())].filter(Boolean).join(", ");
  return {
    name: showName ? patientName(p) : "Emergency card", about: about, rows: rows,
    conditions: chosenConditions, countLine: countLine, bestBefore: longDate(bestBefore())
  };
}

function bestBefore() {
  if (link) return new Date(link.bestBefore);
  var d = new Date(); d.setDate(d.getDate() + Number(el("best-before").value)); return d;
}

async function redraw() {
  var size = el("phone").value.split("x").map(Number), view = cardView(), canvas = document.createElement("canvas");
  drawCard(canvas, size[0], size[1], view, link && link.url);
  var blob = await new Promise(function (done) { canvas.toBlob(done, "image/png"); });
  cardFile = new File([blob], "rescue-card.png", { type: "image/png" });
  var image = el("card-image");
  if (image.src) URL.revokeObjectURL(image.src);
  image.src = URL.createObjectURL(blob);
  image.alt = "Card preview. " + view.name + ". " + view.rows.map(function (r) { return r.title + ": " + (r.names ? r.names.join(", ") : r.note); }).join(". ")
    + ". " + view.countLine.replace(/\.$/, "") + ". Best before " + view.bestBefore + "." + (link ? " Includes a QR code." : " No QR code yet.");
}

el("make").addEventListener("click", async function () {
  el("make").disabled = true; el("status").className = "";
  try {
    // Only one card works at a time, so an old one cannot linger.
    var old = savedLink();
    if (old) { el("status").textContent = "Turning off your last card…"; await turnOffLink(old.id, old.offToken); forgetLink(); }
    link = null;
    el("status").textContent = "Encrypting your summary and making the QR code…";
    link = await createHealthLink(record, bestBefore());
    // The key stays out of storage. Only what is needed to turn the link off is kept.
    try { localStorage.setItem(SAVED, JSON.stringify({ id: link.id, offToken: link.offToken, bestBefore: link.bestBefore, made: new Date().toISOString() })); } catch (e) {}
    await redraw();
    el("save").hidden = false; el("best-before").disabled = true;
    showActive(link, true);
    el("status").textContent = "Your card is ready. Scan the preview with another phone to test it, then save the image.";
  } catch (error) {
    el("status").className = "error";
    el("status").textContent = "The card was not made. " + (error.message || error);
    await redraw();
  }
  el("make").textContent = link ? "Replace this card" : "Make my card";
  el("make").disabled = false;
});

el("save").addEventListener("click", async function () {
  // On iPhone this opens the share sheet, where Save Image adds it to Photos.
  if (navigator.canShare && navigator.canShare({ files: [cardFile] }) && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ files: [cardFile] }); } catch (e) {}
    return;
  }
  var a = document.createElement("a"); a.href = el("card-image").src; a.download = cardFile.name; a.click();
});

el("turn-off").addEventListener("click", async function () {
  var saved = link || savedLink();
  if (!saved) return;
  el("turn-off").disabled = true; el("off-status").className = ""; el("off-status").textContent = "Turning off…";
  try {
    await turnOffLink(saved.id, saved.offToken);
    forgetLink(); link = null;
    el("off-status").textContent = "Your QR code is off. The words on the saved image still show, so change your wallpaper too.";
    el("off-link-box").hidden = true; el("save").hidden = true; el("best-before").disabled = false;
    el("make").textContent = "Make my card"; el("status").textContent = "";
    await redraw();
  } catch (error) {
    el("off-status").className = "error"; el("off-status").textContent = "It was not turned off. " + (error.message || error);
    el("turn-off").disabled = false;
  }
});

function savedLink() { try { return JSON.parse(localStorage.getItem(SAVED)); } catch (e) { return null; } }
function forgetLink() { try { localStorage.removeItem(SAVED); } catch (e) {} }

function showActive(saved, justMade) {
  if (!saved) return;
  var past = new Date(saved.bestBefore) < new Date();
  el("active").hidden = false; el("turn-off").disabled = false; el("off-status").textContent = "";
  el("active-text").textContent = past ? "Your last card is past its best-before date. Make a new one so it matches your record."
    : justMade ? "Your QR code works until " + longDate(new Date(saved.bestBefore)) + ", or until you turn it off."
    : "You made a card on this device that works until " + longDate(new Date(saved.bestBefore)) + ". Making a new one turns it off.";
  el("off-link-box").hidden = false;
  el("off-link").value = new URL("off.html#" + saved.id + "." + saved.offToken, location.href).href;
}

function fillPhones() {
  var ratio = window.devicePixelRatio || 1;
  var here = Math.round(screen.width * ratio) + "x" + Math.round(screen.height * ratio);
  PHONES.forEach(function (p) {
    var o = document.createElement("option"); o.value = p[0]; o.textContent = p[1]; o.selected = p[0] === here; el("phone").appendChild(o);
  });
  el("phone").addEventListener("change", redraw);
  el("best-before").addEventListener("change", redraw);
}

function fillRecord() {
  [["Allergies", record.allergies, "allergies"], ["Medications", record.medications, "medications"], ["Conditions", record.conditions, "conditions"]].forEach(function (r) {
    var d = document.createElement("details"), s = document.createElement("summary"), part = r[1];
    s.textContent = r[0] + (part.state === "ok" ? ": " + part.current.length + " current" : ": could not be checked");
    d.appendChild(s);
    if (part.state !== "ok") say(d, stateMessage(part, r[2]));
    else if (!part.current.length) say(d, "Nothing current is recorded.");
    var list = document.createElement("ul");
    part.current.forEach(function (i) { var li = document.createElement("li"); li.textContent = i.name; list.appendChild(li); });
    if (part.current.length) d.appendChild(list);
    if (part.past.length) say(d, "Left off the card because they are stopped, inactive, or resolved: " + names(part.past).join(", ") + ".");
    el("record").appendChild(d);
  });
}

el("sign-out").addEventListener("click", function (event) {
  event.preventDefault();
  sessionStorage.clear(); // Removes the access token from this tab.
  location.href = "./";
});
