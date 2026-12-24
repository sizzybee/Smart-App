// SMART HEALTH LINK
// 1. Build an International Patient Summary (IPS) from the record.
// 2. Encrypt it in this browser with a new random key.
// 3. Upload only the encrypted file. The host never receives the key.
// 4. Put the file's address and the key in a link, which becomes the QR code.
// Spec: https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html

var LINK_HOST = "https://api.vaxx.link/api/shl"; // Public demo host. Synthetic data only.
var LINK_VIEWER = "https://viewer.tcpdev.org/shlink.html#";

async function createHealthLink(record, bestBefore) {
  var jose = await import("https://cdn.jsdelivr.net/npm/jose@4.15.5/+esm");
  var exp = Math.floor(bestBefore.getTime() / 1000);
  var key = crypto.getRandomValues(new Uint8Array(32)); // 256 bits

  var encrypted = await new jose.CompactEncrypt(new TextEncoder().encode(JSON.stringify(buildIps(record))))
    .setProtectedHeader({ alg: "dir", enc: "A256GCM", cty: "application/fhir+json" })
    .encrypt(key);

  // The host enforces exp. The copy inside the link is only a hint to readers.
  var created = await fetch(LINK_HOST, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ exp: exp })
  });
  if (!created.ok) throw new Error("The link host refused the request (" + created.status + ").");
  var link = await created.json();

  var uploaded = await fetch(LINK_HOST + "/" + link.id + "/file", {
    method: "POST",
    headers: { "content-type": "application/fhir+json", authorization: "Bearer " + link.managementToken },
    body: encrypted
  });
  if (!uploaded.ok) throw new Error("The encrypted summary did not upload (" + uploaded.status + ").");

  var payload = { url: LINK_HOST + "/" + link.id, key: base64url(key), exp: exp, label: "Emergency patient summary" };
  return {
    id: link.id,
    offToken: link.managementToken, // Can turn the link off. Cannot decrypt it.
    url: LINK_VIEWER + "shlink:/" + base64url(new TextEncoder().encode(JSON.stringify(payload))),
    bestBefore: bestBefore.toISOString()
  };
}

// Turns a link off, then checks that it is really off.
async function turnOffLink(id, offToken) {
  var response = await fetch(LINK_HOST + "/" + encodeURIComponent(id), {
    method: "DELETE", headers: { authorization: "Bearer " + offToken }
  });
  var check = await fetch(LINK_HOST + "/" + encodeURIComponent(id), {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ recipient: "Rescue Card off check" })
  });
  if (check.status !== 404) {
    throw new Error("The QR code may still work (host answered " + response.status + ", then " + check.status + ").");
  }
}

// An IPS is a FHIR document: a Bundle whose first entry is a Composition that
// lists the sections. Problems, allergies, and medications are required.
function buildIps(record) {
  var ids = {};
  function entry(resource) {
    var copy = JSON.parse(JSON.stringify(resource));
    var uuid = "urn:uuid:" + crypto.randomUUID();
    if (copy.id) ids[copy.resourceType + "/" + copy.id] = uuid;
    return { fullUrl: uuid, resource: copy };
  }
  var patient = entry(record.patient);
  var parts = [
    { title: "Problems", code: "11450-4", part: record.conditions, items: record.conditions.current },
    { title: "Allergies and Intolerances", code: "48765-2", part: record.allergies,
      items: record.allergies.current.concat(record.allergies.current.length ? [] : record.allergies.noneKnown) },
    { title: "Medications", code: "10160-0", part: record.medications, items: record.medications.current }
  ];
  parts.forEach(function (p) { p.entries = p.items.map(function (i) { return entry(i.resource); }); });

  var composition = entry({
    resourceType: "Composition",
    status: "final",
    type: { coding: [{ system: "http://loinc.org", code: "60591-5", display: "Patient summary Document" }] },
    subject: { reference: patient.fullUrl },
    date: new Date().toISOString(),
    author: [{ display: "Rescue Card, a patient-run app" }],
    title: "International Patient Summary",
    section: parts.map(ipsSection)
  });

  var all = [composition, patient].concat(parts.reduce(function (list, p) { return list.concat(p.entries); }, []));
  // Point each allergy, medication, and problem at the patient in this file.
  all.forEach(function (e) {
    ["subject", "patient"].forEach(function (field) {
      var ref = e.resource[field] && e.resource[field].reference;
      if (ref && ids[ref]) e.resource[field].reference = ids[ref];
    });
  });
  return {
    resourceType: "Bundle", type: "document",
    identifier: { system: "urn:ietf:rfc:3986", value: "urn:uuid:" + crypto.randomUUID() },
    timestamp: new Date().toISOString(),
    entry: all
  };
}

function ipsSection(p) {
  var section = { title: p.title, code: { coding: [{ system: "http://loinc.org", code: p.code }] } };
  var lines;
  if (p.items.length) {
    section.entry = p.entries.map(function (e) { return { reference: e.fullUrl }; });
    lines = p.items.map(function (i) { return i.name + (i.high ? " (high risk)" : ""); });
    if (p.part.more) lines.push("This list may be incomplete.");
  } else {
    // "unavailable" says we do not know. It does not say "none".
    section.emptyReason = { coding: [{
      system: "http://terminology.hl7.org/CodeSystem/list-empty-reason", code: "unavailable", display: "Unavailable"
    }] };
    lines = [p.part.state === "ok" ? "Nothing current is recorded. This does not mean none." : "This information could not be loaded."];
  }
  section.text = {
    status: "generated",
    div: '<div xmlns="http://www.w3.org/1999/xhtml"><ul>' + lines.map(function (l) {
      return "<li>" + escapeXml(l) + "</li>";
    }).join("") + "</ul></div>"
  };
  return section;
}

function escapeXml(text) {
  return String(text).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
}

function base64url(bytes) {
  var binary = "";
  bytes.forEach(function (b) { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}
