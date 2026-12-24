// THE PATIENT'S PAGE: sign-in result, choices, and the circle.

var record = null;
var ticked = {};       // "medications/id": true or false
var replacing = null;  // The person being changed, if any
function el(id) { return document.getElementById(id); }

var LISTS = [["medications", "Medicines"], ["allergies", "Allergies"], ["conditions", "Health conditions"]];

// Starting points only. The patient can change every item.
var ROLES = [
  { id: "family", label: "Family", hint: "Starts with everything", shares: function () { return true; } },
  { id: "homecare", label: "Home care worker", hint: "Starts with medicines and allergies", shares: function (list) { return list !== "conditions"; } },
  { id: "neighbour", label: "Neighbour or friend", hint: "Starts with allergies and a few medicines worth knowing about",
    shares: function (list, item) { return list === "allergies" || (list === "medications" && !!item.group); } }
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
    cameBack = true;
    return loadRecord(client);
  })
  .then(function (data) { record = data; start(); })
  .catch(function (error) {
    el("loading").hidden = true;
    if (!cameBack) { el("signed-out").hidden = false; return; } // Not signed in yet
    el("signed-out").hidden = true; el("error").hidden = false;
    el("error-text").textContent = error.message || String(error);
  });

function start() {
  el("loading").hidden = true; el("app").hidden = false; el("sign-out").hidden = false;
  el("greeting").textContent = firstName(record.patient) + "’s care circle";
  LISTS.forEach(function (l) {
    var part = record[l[0]], what = l[1].toLowerCase();
    if (part.state === "failed") warn("Your " + what + " could not be loaded. This does not mean you have none. Sign in again to retry.");
    if (part.state === "notGranted") warn("You did not give permission to read your " + what + ", so they cannot be shared.");
    if (part.more) warn("You have more " + what + " than this app loads, so the list may be incomplete.");
  });
  if (record.allergies.conflict) warn("Your record says “no known allergies” and also lists an allergy. Ask your clinic to correct it.");
  ROLES.forEach(function (r, i) {
    el("roles").appendChild(choice("radio", r.label, r.hint, i === 0, function () { useRole(); }, r.id));
  });
  useRole();
  showCircle();
}

function warn(text) {
  var p = document.createElement("p"); p.className = "note"; p.textContent = text; el("warnings").appendChild(p);
}

function choice(type, label, hint, checked, onChange, value) {
  var box = document.createElement("label"); box.className = "choice";
  var input = document.createElement("input"); input.type = type; input.checked = checked;
  if (type === "radio") { input.name = "role"; input.value = value; }
  var text = document.createElement("span"); text.textContent = label;
  if (hint) { var small = document.createElement("small"); small.textContent = hint; text.appendChild(small); }
  box.append(input, text);
  input.addEventListener("change", function () { onChange(input.checked); });
  return box;
}

function role() {
  var id = document.querySelector("#roles input:checked").value;
  return ROLES.filter(function (r) { return r.id === id; })[0];
}

// Resets the ticks to the starting point for the chosen kind of helper.
function useRole() {
  LISTS.forEach(function (l) {
    record[l[0]].current.forEach(function (item) { ticked[l[0] + "/" + item.id] = role().shares(l[0], item); });
  });
  drawLists();
}

function drawLists() {
  el("lists").textContent = "";
  LISTS.forEach(function (l) {
    var part = record[l[0]], details = document.createElement("details"), summary = document.createElement("summary");
    details.appendChild(summary);
    function count() {
      summary.textContent = l[1] + ": " + (part.state !== "ok" ? "could not be checked"
        : part.current.length ? part.current.filter(function (i) { return ticked[l[0] + "/" + i.id]; }).length + " of " + part.current.length + " shared" : "none recorded");
    }
    part.current.forEach(function (item) {
      var hint = item.group ? item.group.label : item.high ? "High risk" : "";
      details.appendChild(choice("checkbox", item.name, hint, ticked[l[0] + "/" + item.id], function (on) {
        ticked[l[0] + "/" + item.id] = on; count(); drawPreview();
      }));
    });
    if (!part.current.length) { var p = document.createElement("p"); p.textContent = "Nothing current to share. Helpers will see “Not known”, not “none”."; details.appendChild(p); }
    count(); el("lists").appendChild(details);
  });
  drawPreview();
}

function picked() {
  var result = {};
  LISTS.forEach(function (l) { result[l[0]] = record[l[0]].current.filter(function (i) { return ticked[l[0] + "/" + i.id]; }); });
  return result;
}

function helperName() { return el("name").value.trim(); }

function drawPreview() {
  var who = helperName() || "they";
  el("preview-title").textContent = "What " + who + " will see";
  el("share").textContent = "Share with " + (helperName() || "them");
  el("allergy-warning").hidden = picked().allergies.length === record.allergies.current.length;
  showSummary(buildSummary(record, picked()), el("preview"));
}
el("name").addEventListener("input", drawPreview);

// SHARING
el("form").addEventListener("submit", async function (event) {
  event.preventDefault();
  var chosen = picked(), total = chosen.medications.length + chosen.allergies.length + chosen.conditions.length;
  el("status").className = "error";
  if (!helperName()) { el("status").textContent = "Enter their name first."; el("name").focus(); return; }
  if (!total) { el("status").textContent = "Tick at least one thing to share."; return; }

  el("share").disabled = true; el("status").className = ""; el("status").textContent = "Locking your information and making the link…";
  try {
    var until = new Date(); until.setDate(until.getDate() + Number(el("days").value));
    var code = String(10000 + crypto.getRandomValues(new Uint32Array(1))[0] % 10000).slice(1); // 0000 to 9999
    var link = await createHealthLink(buildSummary(record, chosen), until, code);
    var person = {
      name: helperName(), role: role().id, id: link.id, offToken: link.offToken, until: until.toISOString(),
      shares: LISTS.map(function (l) { return [chosen[l[0]].length, record[l[0]].current.length]; }),
      ticked: Object.keys(ticked).filter(function (k) { return ticked[k]; })
    };
    // The new link works before the old one is turned off.
    var old = replacing, people = readCircle().concat(person);
    saveCircle(people);
    showNewLink(person, link.url, code);
    if (old) await turnOff(old);
    resetForm();
    el("status").textContent = "";
  } catch (error) {
    el("status").className = "error"; el("status").textContent = "Something went wrong. " + (error.message || error);
  }
  el("share").disabled = false;
  showCircle();
});

var newLink = "";
function showNewLink(person, url, code) {
  newLink = url;
  el("ready").hidden = false;
  el("ready-title").textContent = "Ready for " + person.name;
  el("new-code").textContent = code;
  el("open-link").href = url;
  el("send-status").textContent = "";
  el("qr").textContent = "";
  new QRCode(el("qr"), { text: url, width: 320, height: 320, correctLevel: QRCode.CorrectLevel.L });
  el("ready").focus({ preventScroll: true });
  el("ready").scrollIntoView({ block: "start" });
}

el("send").addEventListener("click", async function () {
  var text = firstName(record.patient) + " shared some health information with you. Ask them for the 4-digit code.";
  if (navigator.share) { try { await navigator.share({ text: text, url: newLink }); return; } catch (e) { if (e.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(text + " " + newLink); el("send-status").textContent = "Copied. Paste it into a text or email."; }
  catch (e) { el("send-status").textContent = "Copying is blocked here. Use “See it as they will” and copy the address."; }
});

function resetForm() {
  replacing = null; el("name").value = ""; el("cancel").hidden = true; el("form-title").textContent = "Add someone";
  document.querySelector("#roles input").checked = true; el("days").value = "30"; useRole();
}
el("cancel").addEventListener("click", function () { resetForm(); el("status").textContent = ""; });

// THE CIRCLE
// Saved only in this browser: names, dates, and the tokens that turn links off.
// The codes and the keys that open summaries are never saved.
function circleKey() { return "care-circle/" + record.patient.id; }
function readCircle() { try { return JSON.parse(localStorage.getItem(circleKey())) || []; } catch (e) { return []; } }
function saveCircle(people) { try { localStorage.setItem(circleKey(), JSON.stringify(people)); } catch (e) {} }
function hasEnded(person) { return new Date(person.until) < new Date(); }

async function turnOff(person) {
  if (!hasEnded(person)) await turnOffLink(person.id, person.offToken);
  saveCircle(readCircle().filter(function (p) { return p.id !== person.id; }));
}

function joinWords(words) {
  if (words.length < 3) return words.join(" and ");
  return words.slice(0, -1).join(", ") + ", and " + words[words.length - 1];
}

function sharedWords(person) {
  var words = LISTS.map(function (l, i) {
    var n = person.shares[i][0], all = person.shares[i][1];
    return n ? (n === all ? "all " : n + " of " + all + " ") + l[1].toLowerCase() : "";
  }).filter(Boolean);
  return "Can see " + joinWords(words) + ".";
}

function showCircle() {
  var people = readCircle(), active = people.filter(function (p) { return !hasEnded(p); });
  el("circle-text").textContent = active.length
    ? joinWords(active.map(function (p) { return p.name; })) + (active.length === 1 ? " can" : " can each") + " see what you chose. People closer to the middle see more."
    : "Nobody can see your information yet.";
  drawRings(el("rings"), firstName(record.patient), active);
  el("people-section").hidden = !people.length && !el("people-status").textContent;
  el("people").textContent = "";
  people.forEach(function (person) {
    var li = document.createElement("li"), text = document.createElement("div"), buttons = document.createElement("div");
    var name = document.createElement("strong"), what = document.createElement("p"), when = document.createElement("p");
    name.textContent = person.name; what.textContent = sharedWords(person);
    when.className = "quiet"; when.textContent = hasEnded(person) ? "Ended " + longDate(person.until) : "Until " + longDate(person.until);
    text.append(name, what, when); buttons.className = "actions";
    var change = document.createElement("button"); change.type = "button"; change.className = "plain";
    change.textContent = hasEnded(person) ? "Share again" : "Change"; change.setAttribute("aria-label", change.textContent + " " + person.name);
    change.addEventListener("click", function () { startChange(person); });
    var off = document.createElement("button"); off.type = "button"; off.className = "off";
    off.textContent = hasEnded(person) ? "Remove" : "Turn off"; off.setAttribute("aria-label", off.textContent + " " + person.name);
    off.addEventListener("click", async function () {
      off.disabled = true; el("people-status").className = ""; el("people-status").textContent = "Turning off " + person.name + "’s link…";
      try {
        await turnOff(person);
        el("people-status").textContent = person.name + " can no longer open your information.";
        if (replacing && replacing.id === person.id) resetForm();
        el("ready").hidden = true;
      } catch (error) { el("people-status").className = "error"; el("people-status").textContent = "It was not turned off. " + (error.message || error); }
      showCircle();
    });
    buttons.append(change, off); li.append(text, buttons); el("people").appendChild(li);
  });
}

function startChange(person) {
  replacing = person;
  el("name").value = person.name; el("cancel").hidden = false; el("form-title").textContent = "Change what " + person.name + " sees";
  document.querySelector('#roles input[value="' + person.role + '"]').checked = true;
  Object.keys(ticked).forEach(function (k) { ticked[k] = person.ticked.indexOf(k) !== -1; });
  drawLists();
  el("status").className = ""; el("status").textContent = "Their old link stops working when you share. They will need the new link and code.";
  el("add").scrollIntoView({ block: "start" });
}

// Closer to the middle means that person sees more of the record.
function drawRings(svg, middle, people) {
  var ns = "http://www.w3.org/2000/svg";
  svg.textContent = "";
  function draw(tag, attributes, text) {
    var node = document.createElementNS(ns, tag);
    Object.keys(attributes).forEach(function (k) { node.setAttribute(k, attributes[k]); });
    if (text) node.textContent = text;
    svg.appendChild(node);
  }
  [[190, "#ffffff"], [135, "#eef2ff"], [80, "#b9c9ff"]].forEach(function (r) { draw("circle", { cx: 200, cy: 200, r: r[0], fill: r[1], stroke: "#1c1f4a", "stroke-width": 2 }); });
  draw("circle", { cx: 200, cy: 200, r: 44, fill: "#1c1f4a" });
  draw("text", { x: 200, y: 207, "font-size": 20, "font-weight": 700, style: "fill:#fff" }, middle.slice(0, 8));
  people.slice(0, 8).forEach(function (p, i) {
    var seen = p.shares.reduce(function (n, s) { return n + s[0]; }, 0), all = p.shares.reduce(function (n, s) { return n + s[1]; }, 0);
    var share = all ? seen / all : 0, distance = share > 0.8 ? 82 : share > 0.4 ? 124 : 160;
    var angle = (i / Math.min(people.length, 8)) * 2 * Math.PI - Math.PI / 2;
    var x = 200 + distance * Math.cos(angle), y = 200 + distance * Math.sin(angle);
    draw("circle", { cx: x, cy: y, r: 30, fill: "#ffd45c", stroke: "#1c1f4a", "stroke-width": 2 });
    draw("text", { x: x, y: y + 5, "font-size": 15, "font-weight": 700 }, shortName(p.name));
  });
}

function shortName(name) {
  var words = name.split(" ");
  return (/\.$/.test(words[0]) && words[1] ? words[1] : words[0]).slice(0, 7); // "Mr. Lee" becomes "Lee"
}

// Example on the welcome page
drawRings(el("example"), "You", [
  { name: "Priya", shares: [[10, 10]] }, { name: "Dana", shares: [[6, 10]] }, { name: "Mr. Lee", shares: [[2, 10]] }
]);

el("sign-out").addEventListener("click", function (event) {
  event.preventDefault();
  sessionStorage.clear(); // Removes the access token from this tab.
  location.href = "./";
});
