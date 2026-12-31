(() => {
  "use strict";

  function isOn(v) {
    return v === true || v === 1 || v === "1" || v === "true" || v === "True";
  }

  function isOff(v) {
    return v === false || v === 0 || v === "0" || v === "false" || v === "False";
  }

  function isNone(v) {
    return v == null || v === "" || v === "null" || v === "none" || v === "None";
  }

  function boolText(v) {
    if (isOn(v)) return "True (1)";
    if (isOff(v)) return "False (0)";
    return null;
  }

  function fmtBool(v) {
    if (isNone(v)) return "None";
    const b = boolText(v);
    if (b) return b;
    return "None";
  }

  function boolHtml(v) {
    if (isOn(v)) return 'True <span class="py-bit">(1)</span>';
    if (isOff(v)) return 'False <span class="py-bit">(0)</span>';
    return null;
  }

  function valueText(v) {
    const b = boolText(v);
    if (b) return b;
    if (isNone(v)) return "None";
    return String(v);
  }

  function valueHtml(v) {
    const b = boolHtml(v);
    if (b) return b;
    if (isNone(v)) return "None";
    return String(v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  const api = { isOn: isOn, isOff: isOff, isNone: isNone, boolText: boolText, boolHtml: boolHtml, valueText: valueText, valueHtml: valueHtml, fmtBool: fmtBool };
  if (typeof window !== "undefined") window.PyLabels = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
