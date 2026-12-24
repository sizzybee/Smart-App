// THE SHARED SUMMARY
// buildSummary() makes the file one helper receives. showSummary() displays it.
// The patient's preview and the helper's page use the same two functions, so
// the preview is exactly what the helper will see.

// "Withheld" means the patient chose not to share a section. "Unavailable"
// means the information is missing or could not be loaded.
var EMPTY_REASONS = { withheld: "Information Withheld", unavailable: "Unavailable" };

// picked = { allergies: [items], medications: [items], conditions: [items] }
// extras = { note: "text", changes: ["Added: ..."] }, both optional
function buildSummary(record, picked, extras) {
  extras = extras || {};
  var now = new Date().toISOString();
  // Only a name and birth year. No address, phone, or health card number.
  var patient = entry({
    resourceType: "Patient",
    name: [{ text: patientName(record.patient) }],
    birthDate: (record.patient.birthDate || "").slice(0, 4) || undefined
  });

  var sections = [
    { title: "Medications", code: "10160-0", part: record.medications, items: picked.medications },
    { title: "Allergies and Intolerances", code: "48765-2", part: record.allergies, items: picked.allergies },
    { title: "Problems", code: "11450-4", part: record.conditions, items: picked.conditions }
  ].map(function (s) {
    s.entries = s.items.map(function (item) { return entry(onlyNeededFields(item.resource, patient.fullUrl)); });
    return s;
  });

  // An International Patient Summary is a FHIR document: a Bundle whose first
  // entry is a Composition that lists the sections.
  var composition = entry({
    resourceType: "Composition", status: "final",
    type: { coding: [{ system: "http://loinc.org", code: "60591-5", display: "Patient summary Document" }] },
    subject: { reference: patient.fullUrl },
    date: now,
    author: [{ display: "Care Circle, a patient-run app" }],
    title: "Patient summary, chosen by the patient",
    section: wordSections(extras, patientName(record.patient)).concat(sections.map(section))
  });

  return {
    resourceType: "Bundle", type: "document", timestamp: now,
    identifier: { system: "urn:ietf:rfc:3986", value: "urn:uuid:" + crypto.randomUUID() },
    entry: [composition, patient].concat(sections.reduce(function (all, s) { return all.concat(s.entries); }, []))
  };
}

function entry(resource) { return { fullUrl: "urn:uuid:" + crypto.randomUUID(), resource: resource }; }

// Records can say more than their title. A prescription may carry the reason
// for it, which would reveal a condition the patient hid. Copy only what is shown.
function onlyNeededFields(resource, patientUrl) {
  var keep = {
    MedicationRequest: ["status", "intent", "medicationCodeableConcept", "medicationReference", "authoredOn"],
    AllergyIntolerance: ["clinicalStatus", "verificationStatus", "criticality", "code"],
    Condition: ["clinicalStatus", "verificationStatus", "code"]
  }[resource.resourceType];
  var copy = { resourceType: resource.resourceType };
  keep.forEach(function (field) { if (resource[field] !== undefined) copy[field] = JSON.parse(JSON.stringify(resource[field])); });
  copy[resource.resourceType === "AllergyIntolerance" ? "patient" : "subject"] = { reference: patientUrl };
  return copy;
}

// The note and the list of changes are words, not coded records.
function wordSections(extras, name) {
  var made = [];
  if (extras.note) made.push({ title: "Note from " + name, text: words([extras.note]) });
  if (extras.changes && extras.changes.length) made.push({ title: "What changed", text: words(extras.changes) });
  return made;
}

function words(lines) {
  return { status: "generated", div: '<div xmlns="http://www.w3.org/1999/xhtml"><ul>' + lines.map(function (l) {
    return "<li>" + l.replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }) + "</li>";
  }).join("") + "</ul></div>" };
}

// Reads the lines back as plain text, so nothing in them can run as code.
function linesOf(s) {
  var page = new DOMParser().parseFromString(s.text.div, "text/html");
  return Array.from(page.querySelectorAll("li")).map(function (li) { return li.textContent; });
}

function section(s) {
  var made = { title: s.title, code: { coding: [{ system: "http://loinc.org", code: s.code }] } };
  var lines = s.items.map(function (i) { return i.name; });
  if (s.entries.length) {
    made.entry = s.entries.map(function (e) { return { reference: e.fullUrl }; });
  } else {
    var reason = s.part.state === "ok" && s.part.current.length ? "withheld" : "unavailable";
    made.emptyReason = { coding: [{ system: "http://terminology.hl7.org/CodeSystem/list-empty-reason", code: reason, display: EMPTY_REASONS[reason] }] };
    lines = [reason === "withheld" ? "Not shared." : "Not known. This does not mean none."];
  }
  made.text = words(lines);
  return made;
}

// Draws a summary for a helper: plain words, medicines worth knowing first.
function showSummary(bundle, box) {
  var byUrl = {};
  bundle.entry.forEach(function (e) { byUrl[e.fullUrl] = e.resource; });
  var composition = bundle.entry[0].resource;
  var patient = byUrl[composition.subject.reference];
  function add(tag, text, parent, className) {
    var node = document.createElement(tag);
    node.textContent = text || "";
    if (className) node.className = className;
    (parent || box).appendChild(node);
    return node;
  }

  box.textContent = "";
  add("h2", patientName(patient));
  add("p", (patient.birthDate ? "Born " + patient.birthDate + ". " : "") + "From the record on " + longDate(composition.date) + ".", box, "quiet");
  add("p", "This is what " + firstName(patient) + " chose to share. It may not be everything.", box, "note");

  if (daysSince(composition.date) > OLD_COPY_DAYS) {
    add("p", "This copy is " + daysSince(composition.date) + " days old. Check with " + firstName(patient) + " before relying on it.", box, "note old");
  }

  composition.section.forEach(function (s) {
    var kind = s.code ? s.code.coding[0].code : "";
    if (!kind) {
      var isNote = s.title !== "What changed", block = add("div", "", box, isNote ? "from" : "changed");
      add("h3", isNote ? "A note from " + firstName(patient) : "What changed on " + longDate(composition.date), block);
      if (isNote) { add("p", linesOf(s).join(" "), block); return; }
      var changedList = add("ul", "", block);
      linesOf(s).forEach(function (l) { add("li", l, changedList); });
      return;
    }
    var title = { "10160-0": "Medicines", "48765-2": "Allergies", "11450-4": "Health conditions" }[kind] || s.title;
    add("h3", title);
    if (!s.entry) {
      var reason = s.emptyReason && s.emptyReason.coding[0].code;
      add("p", reason === "withheld" ? "Not shared with you." : "Not known. This does not mean there are none.");
      return;
    }
    var items = s.entry.map(function (ref) {
      var r = byUrl[ref.reference];
      var name = conceptText(r.code || r.medicationCodeableConcept) || (r.medicationReference && r.medicationReference.display) || "Name not recorded";
      return { name: name, high: r.criticality === "high", group: kind === "10160-0" ? findMedicationGroup(name) : null };
    });
    items.sort(function (a, b) { return (b.high || !!b.group) - (a.high || !!a.group); });
    var list = add("ul", "", box, "items");
    items.forEach(function (i) {
      var li = add("li", "", list, i.high || i.group ? "key" : "");
      add("strong", i.name, li);
      if (i.high) add("span", "High-risk allergy", li);
      if (i.group) add("span", i.group.label + ". " + i.group.plain, li);
    });
    if (kind === "10160-0") add("p", "On file does not always mean taken today. Medicines without a note can still matter.", box, "quiet");
  });
}

// A long link can outlive the facts in it, so old copies say so.
var OLD_COPY_DAYS = 30;
function daysSince(date) { return Math.floor((new Date() - new Date(date)) / 86400000); }

function firstName(patient) { return patientName(patient).split(" ")[0]; }
function longDate(date) { return new Date(date).toLocaleDateString("en-CA", { year: "numeric", month: "long", day: "numeric" }); }
