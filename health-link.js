// SMART HEALTH LINKS
// Each helper gets a separate link, so each can be turned off separately.
//
// To share:  encrypt the summary here, upload only the encrypted file, then put
//            its address and key in the link. The host never receives the key.
// To open:   the link alone is not enough. The host also asks for the code.
// Spec: https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html

var LINK_HOST = "https://api.vaxx.link/api/shl"; // Public demo host. Synthetic data only.
var JOSE = "https://cdn.jsdelivr.net/npm/jose@4.15.5/+esm";

// until = Date. code = the four digits the patient tells the helper.
async function createHealthLink(summary, until, code) {
  var exp = Math.floor(until.getTime() / 1000);
  var key = crypto.getRandomValues(new Uint8Array(32)); // 256 bits

  // The host enforces both the end date and the code.
  var created = await fetch(LINK_HOST, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ exp: exp, passcode: code })
  });
  if (!created.ok) throw new Error("The link host refused the request (" + created.status + ").");
  var link = await created.json();
  var made = { id: link.id, offToken: link.managementToken, key: base64url(key) };
  await uploadSummary(made, summary);

  // Flag P tells any reader to ask for a passcode.
  var payload = { url: LINK_HOST + "/" + made.id, flag: "P", key: made.key, exp: exp, label: "Shared health summary" };
  var shlink = "shlink:/" + base64url(new TextEncoder().encode(JSON.stringify(payload)));
  made.url = new URL("view.html#" + shlink, location.href).href;
  return made;
}

// Encrypts a summary and adds it to a link. Used for the first copy and for
// updates, so a helper keeps the same link and code after an update.
async function uploadSummary(link, summary) {
  var jose = await import(JOSE);
  var encrypted = await new jose.CompactEncrypt(new TextEncoder().encode(JSON.stringify(summary)))
    .setProtectedHeader({ alg: "dir", enc: "A256GCM", cty: "application/fhir+json" })
    .encrypt(fromBase64url(link.key));
  var uploaded = await fetch(LINK_HOST + "/" + link.id + "/file", {
    method: "POST",
    headers: { "content-type": "application/fhir+json", authorization: "Bearer " + link.offToken },
    body: encrypted
  });
  if (!uploaded.ok) throw new Error("The encrypted summary did not upload (" + uploaded.status + ").");
}

// Opens a link for a helper. Throws an Error with a "kind" the page explains.
async function openHealthLink(address, code) {
  var payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(fromBase64url(address.split("shlink:/")[1])));
  } catch (e) { throw problem("broken"); }

  // The key stays in this browser. Only the code goes to the host.
  var answer = await fetch(payload.url, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ recipient: "Care Circle helper", passcode: code })
  });
  if (answer.status === 401) throw problem("code");
  if (answer.status === 404) throw problem("ended");
  if (!answer.ok) throw problem("host");

  var files = (await answer.json()).files || [];
  if (!files.length) throw problem("ended");
  var jose = await import(JOSE);
  var summaries = await Promise.all(files.map(async function (file) {
    var encrypted = file.embedded || await (await fetch(file.location)).text();
    var opened = await jose.compactDecrypt(encrypted, fromBase64url(payload.key));
    return JSON.parse(new TextDecoder().decode(opened.plaintext));
  }));
  // Each update adds a file, so show the newest.
  summaries.sort(function (a, b) { return new Date(b.timestamp) - new Date(a.timestamp); });
  return { summary: summaries[0], until: payload.exp ? new Date(payload.exp * 1000) : null };
}

function problem(kind) { var e = new Error(kind); e.kind = kind; return e; }

// Turns a link off, then checks that it is really off.
async function turnOffLink(id, offToken) {
  var address = LINK_HOST + "/" + encodeURIComponent(id);
  await fetch(address, { method: "DELETE", headers: { authorization: "Bearer " + offToken } }).catch(function () {});
  var check = await fetch(address, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ recipient: "Care Circle off check" })
  });
  if (check.status !== 404) throw new Error("The link may still work. Check your connection and try again.");
}

function base64url(bytes) {
  var binary = "";
  bytes.forEach(function (b) { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromBase64url(text) {
  return Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), function (c) { return c.charCodeAt(0); });
}
