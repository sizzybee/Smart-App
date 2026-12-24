// MEDICATION GROUPS
// Turns a long medication list into a few plain alerts. This list is short on
// purpose: each group has a published reason a responder may need to know it.
// A medication that matches nothing is NOT safe or unimportant. The card
// always points to the full list.
//
// Matching uses medication names, so a misspelled or unlisted brand is missed.

var MEDICATION_GROUPS = [
  {
    id: "anticoagulant",
    alert: "BLOOD THINNER",
    symbol: "drop",
    why: "Taking an anticoagulant is a risk criterion when injured patients are triaged.",
    source: "National Guideline for the Field Triage of Injured Patients, 2021",
    sourceUrl: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9323557",
    names: ["warfarin", "coumadin", "apixaban", "eliquis", "rivaroxaban", "xarelto",
      "dabigatran", "pradaxa", "edoxaban", "savaysa", "lixiana", "enoxaparin", "lovenox",
      "dalteparin", "fragmin", "tinzaparin", "fondaparinux", "heparin"]
  },
  {
    id: "glucose",
    alert: "LOW BLOOD SUGAR RISK",
    symbol: "down",
    why: "Insulin and oral diabetes medicines are a leading cause of emergency hospital stays from medicines in older adults, nearly all from low blood sugar.",
    source: "Budnitz et al., N Engl J Med, 2011; JAMA Internal Medicine commentary (PMC4428672)",
    sourceUrl: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4428672",
    // Metformin is left out: this group is insulin and sulfonylureas.
    names: ["insulin", "lantus", "basaglar", "toujeo", "levemir", "tresiba", "humalog",
      "novolog", "novorapid", "humulin", "novolin", "glyburide", "glibenclamide", "glipizide",
      "gliclazide", "diamicron", "glimepiride"]
  },
  {
    id: "steroid",
    alert: "STEROID MEDICINE",
    symbol: "square",
    why: "People on long-term steroids can be at risk of adrenal crisis when ill or injured. The app cannot tell how long someone has taken them.",
    source: "Simpson et al., Clinical Medicine, 2020 (NHS Steroid Emergency Card)",
    sourceUrl: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7385786",
    names: ["prednisone", "prednisolone", "methylprednisolone", "medrol", "hydrocortisone",
      "cortef", "dexamethasone"]
  },
  {
    id: "antiplatelet",
    alert: "ANTIPLATELET MEDICINE",
    symbol: "drop",
    why: "Anticoagulants and antiplatelets raise the risk of serious bleeding in older adults, even after minor injury.",
    source: "South East Scotland Major Trauma Guidelines, Silver Trauma",
    sourceUrl: "https://rightdecisions.scot.nhs.uk/south-east-scotland-major-trauma-guidelines/reception-resuscitation/silver-trauma",
    names: ["clopidogrel", "plavix", "ticagrelor", "brilinta", "prasugrel", "effient",
      "dipyridamole", "aspirin", "acetylsalicylic acid"]
  }
];

// Supplies, skin and eye products, and line flushes share names with the
// medicines above but do not carry the same meaning.
var NOT_A_MATCH = /\b(syringes?|needles?|test strips?|lancets?|cream|ointment|lotion|gel|topical|ophthalmic|otic|nasal|flush|lock)\b/i;

// Returns the group for one medication name, or null.
function findMedicationGroup(text) {
  if (!text || NOT_A_MATCH.test(text)) return null;
  for (var i = 0; i < MEDICATION_GROUPS.length; i++) {
    var group = MEDICATION_GROUPS[i];
    var matched = group.names.some(function (name) {
      return new RegExp("\\b" + name + "\\b", "i").test(text);
    });
    if (matched) return group;
  }
  return null;
}
