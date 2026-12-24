// MEDICINES WORTH KNOWING ABOUT
// Marks a few medicines a helper should notice in a long list. The list is
// short on purpose, and each group has a published source. A medicine that
// matches nothing is NOT unimportant, and the page says so.
//
// Matching uses names, so a misspelled or unlisted brand is missed.

var MEDICATION_GROUPS = [
  {
    id: "anticoagulant",
    label: "Blood thinner",
    plain: "Can make bleeding worse after a fall or injury.",
    source: "South East Scotland Major Trauma Guidelines, Silver Trauma",
    names: ["warfarin", "coumadin", "apixaban", "eliquis", "rivaroxaban", "xarelto",
      "dabigatran", "pradaxa", "edoxaban", "savaysa", "lixiana", "enoxaparin", "lovenox",
      "dalteparin", "fragmin", "tinzaparin", "fondaparinux", "heparin"]
  },
  {
    id: "glucose",
    label: "Diabetes medicine",
    plain: "Can cause low blood sugar.",
    source: "JAMA Internal Medicine commentary, PMC4428672",
    names: ["insulin", "lantus", "basaglar", "toujeo", "levemir", "tresiba", "humalog",
      "novolog", "novorapid", "humulin", "novolin", "glyburide", "glibenclamide", "glipizide",
      "gliclazide", "diamicron", "glimepiride"]
  },
  {
    id: "steroid",
    label: "Steroid",
    plain: "Emergency staff may need to know if it is taken long term.",
    source: "Simpson et al., Clinical Medicine, 2020 (NHS Steroid Emergency Card)",
    names: ["prednisone", "prednisolone", "methylprednisolone", "medrol", "hydrocortisone",
      "cortef", "dexamethasone"]
  },
  {
    id: "antiplatelet",
    label: "Affects clotting",
    plain: "Can make bleeding worse after a fall or injury.",
    source: "South East Scotland Major Trauma Guidelines, Silver Trauma",
    names: ["clopidogrel", "plavix", "ticagrelor", "brilinta", "prasugrel", "effient",
      "dipyridamole", "aspirin", "acetylsalicylic acid"]
  }
];

// Supplies, skin and eye products, and line flushes share names with the
// medicines above but do not carry the same meaning.
var NOT_A_MATCH = /\b(syringes?|needles?|test strips?|lancets?|cream|ointment|lotion|gel|topical|ophthalmic|otic|nasal|flush|lock)\b/i;

// Returns the group for one medicine's name, or null.
function findMedicationGroup(text) {
  if (!text || NOT_A_MATCH.test(text)) return null;
  for (var i = 0; i < MEDICATION_GROUPS.length; i++) {
    var matched = MEDICATION_GROUPS[i].names.some(function (name) {
      return new RegExp("\\b" + name + "\\b", "i").test(text);
    });
    if (matched) return MEDICATION_GROUPS[i];
  }
  return null;
}
