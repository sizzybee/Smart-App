// READING THE HEALTH RECORD
// Each part of the record ends in one of these states, so the app never
// confuses "we could not check" with "there is nothing":
//   ok         the server answered
//   failed     the request failed
//   notGranted the patient or server did not give permission

async function loadRecord(client) {
  // The access token response says which patient this is (patient context).
  // Every search below is limited to that one patient.
  var parts = await Promise.all([
    client.patient.read(),
    searchPart(client, "AllergyIntolerance"),
    searchPart(client, "MedicationRequest"),
    searchPart(client, "Condition")
  ]);
  return {
    patient: parts[0],
    allergies: sortAllergies(parts[1]),
    medications: sortMedications(parts[2]),
    conditions: sortConditions(parts[3])
  };
}

async function searchPart(client, type) {
  // Granted scopes can differ from requested ones, so check before asking.
  var granted = client.getState("tokenResponse.scope") || "";
  if (granted && !hasReadScope(granted, type)) return { state: "notGranted", all: [] };
  try {
    var bundle = await client.request(type + "?patient=" + encodeURIComponent(client.patient.id) + "&_count=200");
    var all = (bundle.entry || []).map(function (e) { return e.resource; })
      .filter(function (r) { return r && r.resourceType === type; });
    var more = (bundle.link || []).some(function (l) { return l.relation === "next"; });
    return { state: "ok", all: all, more: more };
  } catch (error) {
    console.error(type + " search failed", error);
    return { state: "failed", all: [] };
  }
}

// Accepts patient/X.read, patient/X.rs, patient/*.read, and patient/*.*
function hasReadScope(granted, type) {
  return granted.split(/\s+/).some(function (scope) {
    var m = scope.match(/^(?:patient|user)\/([^.]+)\.([^?]+)/);
    return m && (m[1] === "*" || m[1] === type) && (/^(read|\*)$/.test(m[2]) || /^c?ru?d?s$/.test(m[2]));
  });
}

function statusCode(concept) {
  return concept && concept.coding && concept.coding[0] ? concept.coding[0].code : "";
}

// Records marked as mistakes or ruled out are never shown.
function isRetracted(resource) {
  return ["entered-in-error", "refuted"].indexOf(statusCode(resource.verificationStatus)) !== -1;
}

// SNOMED CT codes that say "no known allergy" rather than naming one.
var NO_KNOWN_ALLERGY = ["716186003", "409137002", "428607008", "429625007"];

function sortAllergies(part) {
  part.current = []; part.past = []; part.noneKnown = [];
  part.all.forEach(function (a) {
    if (isRetracted(a)) return;
    var codes = ((a.code && a.code.coding) || []).map(function (c) { return c.code; });
    // A missing status counts as current: hiding a real allergy is worse.
    var past = ["inactive", "resolved"].indexOf(statusCode(a.clinicalStatus)) !== -1;
    var item = {
      id: a.id, resource: a,
      name: conceptText(a.code) || "Allergy with no name recorded",
      high: a.criticality === "high",
      low: a.criticality === "low"
    };
    if (past) part.past.push(item);
    else if (codes.some(function (c) { return NO_KNOWN_ALLERGY.indexOf(c) !== -1; })) part.noneKnown.push(item);
    else part.current.push(item);
  });
  part.current = uniqueByName(part.current).sort(function (a, b) { return b.high - a.high; });
  // The record says both "none known" and names an allergy.
  part.conflict = part.current.length > 0 && part.noneKnown.length > 0;
  return part;
}

function sortMedications(part) {
  part.current = []; part.past = [];
  part.all.forEach(function (m) {
    if (m.status === "entered-in-error" || m.doNotPerform) return;
    var concept = m.medicationCodeableConcept;
    var name = conceptText(concept) || (m.medicationReference && m.medicationReference.display) || "Medication with no name recorded";
    var searchText = [name].concat(((concept && concept.coding) || []).map(function (c) { return c.display || ""; })).join(" | ");
    var item = { id: m.id, resource: m, name: name, group: findMedicationGroup(searchText) };
    (m.status === "active" ? part.current : part.past).push(item);
  });
  part.current = uniqueByName(part.current);
  // One alert per group, in a fixed order, so the card always reads the same way.
  part.alerts = MEDICATION_GROUPS.map(function (group) {
    return { group: group, items: part.current.filter(function (i) { return i.group === group; }) };
  }).filter(function (alert) { return alert.items.length; });
  return part;
}

function sortConditions(part) {
  part.current = []; part.past = [];
  part.all.forEach(function (c) {
    if (isRetracted(c)) return;
    var past = ["inactive", "remission", "resolved"].indexOf(statusCode(c.clinicalStatus)) !== -1;
    (past ? part.past : part.current).push({ id: c.id, resource: c, name: conceptText(c.code) || "Condition with no name recorded" });
  });
  part.current = uniqueByName(part.current);
  return part;
}

function uniqueByName(items) {
  var seen = {};
  return items.filter(function (i) {
    var key = i.name.toLowerCase();
    if (seen[key]) {
      if (i.high) seen[key].high = true;
      return false;
    }
    seen[key] = i;
    return true;
  });
}

// Prefers the human-readable text, then the code's display name. Drops SNOMED
// endings such as "(disorder)".
function conceptText(concept) {
  if (!concept) return "";
  var coding = (concept.coding || []).filter(function (c) { return c.display; })[0];
  return (concept.text || (coding && coding.display) || "")
    .replace(/\s*\((disorder|finding|situation|substance|organism)\)$/i, "").trim();
}

function patientName(patient) {
  var names = patient.name || [];
  var name = names.filter(function (n) { return n.use === "official"; })[0] || names[0];
  if (!name) return "Name not recorded";
  return name.text || ((name.given || []).join(" ") + " " + (name.family || "")).trim() || "Name not recorded";
}
