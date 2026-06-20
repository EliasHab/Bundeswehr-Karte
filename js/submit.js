/*
 * Community-Einreichung neuer Standorte (oeffentlicher Flow).
 *
 * Nutzer koennen einen fehlenden Standort vorschlagen, indem sie einen Punkt
 * setzen, eine Flaeche zeichnen oder eine Adresse suchen und ein kurzes Formular
 * ausfuellen. Die Daten werden NICHT direkt zur Karte hinzugefuegt, sondern per
 * E-Mail (FormSubmit.co, siehe CONFIG.submit) an den Betreiber gesendet. Erst
 * nach manueller Pruefung uebernimmt der Betreiber den Eintrag in data/.
 *
 * Dieser Flow ist bewusst vom Admin-„Eigene Gebiete"-Editmodus in app.js getrennt
 * und nutzt einen eigenen Vorschau-Layer (submitLayer), damit der dortige
 * Zeichen-Zustand unberuehrt bleibt. Geometrie- und Formular-Helfer aus app.js
 * (dedupeLatLngs, latLngsToPolygonGeometry, build*Options, detectFederalState*,
 * escapeHtml/escapeAttr, geometryCenter) werden wiederverwendet.
 */

let submitControl = null;
let submitLayer = null;
let submitState = null; // { mode: "point"|"area", points: [] }
let submitPickHandler = null;

// ---------------------------------------------------------------------------
// Control
// ---------------------------------------------------------------------------

function addSubmitControl() {
  if (!CONFIG.submit || !CONFIG.submit.enabled) return;

  submitControl = L.control({ position: "topleft" });
  submitControl.onAdd = function () {
    const div = L.DomUtil.create("div", "submit-control");
    div.innerHTML =
      '<div class="submit-title">Standort vorschlagen</div>' +
      '<div class="submit-panel">' +
      '<p class="submit-intro">Fehlt ein Standort? Setze einen Punkt, zeichne die Fläche oder suche eine Adresse – dein Vorschlag wird per E-Mail geprüft und erst nach Bestätigung ergänzt.</p>' +
      '<div class="submit-actions">' +
      '<button type="button" class="edit-button" data-submit-action="point">Punkt setzen</button>' +
      '<button type="button" class="edit-button" data-submit-action="area">Fläche zeichnen</button>' +
      '<button type="button" class="edit-button" data-submit-action="finish" hidden>Fläche abschließen</button>' +
      '<button type="button" class="edit-button" data-submit-action="cancel" hidden>Abbrechen</button>' +
      "</div>" +
      '<form class="submit-search-form">' +
      '<label class="sr-only" for="submit-search-input">Adresse oder Ort suchen</label>' +
      '<input id="submit-search-input" name="q" type="search" autocomplete="off" placeholder="Adresse oder Ort" />' +
      '<button type="submit" title="Suchen">Suchen</button>' +
      "</form>" +
      '<div class="submit-status" aria-live="polite"></div>' +
      "</div>";

    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);

    div.addEventListener("click", handleSubmitControlClick);
    const form = div.querySelector(".submit-search-form");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      const input = form.querySelector('input[name="q"]');
      submitGeocode(String(input.value || "").trim(), div);
    });

    return div;
  };
  submitControl.addTo(map);
}

function handleSubmitControlClick(e) {
  const button = e.target.closest("[data-submit-action]");
  if (!button || button.disabled) return;
  L.DomEvent.stop(e);
  const action = button.getAttribute("data-submit-action");

  if (action === "point") startPointPick();
  else if (action === "area") startAreaDrawing();
  else if (action === "finish") finishAreaDrawing();
  else if (action === "cancel") cancelSubmitGeometry();
}

function submitStatusEl() {
  return document.querySelector(".submit-control .submit-status");
}

function setSubmitStatus(text) {
  const el = submitStatusEl();
  if (el) el.textContent = text || "";
}

function toggleSubmitButtons(drawing) {
  const ctrl = document.querySelector(".submit-control");
  if (!ctrl) return;
  const show = (sel, on) => {
    const b = ctrl.querySelector('[data-submit-action="' + sel + '"]');
    if (b) b.hidden = !on;
  };
  show("point", !drawing);
  show("area", !drawing);
  show("finish", drawing);
  show("cancel", drawing);
}

function ensureSubmitLayer() {
  if (!submitLayer) submitLayer = L.layerGroup().addTo(map);
  return submitLayer;
}

// ---------------------------------------------------------------------------
// Geometrie erfassen
// ---------------------------------------------------------------------------

function startPointPick() {
  cancelSubmitGeometry();
  setSubmitStatus("Bitte einen Punkt in der Karte anklicken.");
  map.getContainer().classList.add("is-picking-location");
  if (submitPickHandler) map.off("click", submitPickHandler);
  submitPickHandler = function (e) {
    map.getContainer().classList.remove("is-picking-location");
    submitPickHandler = null;
    setSubmitStatus("");
    const geometry = { type: "Point", coordinates: [e.latlng.lng, e.latlng.lat] };
    showSubmitForm(geometry);
  };
  map.once("click", submitPickHandler);
}

function startAreaDrawing() {
  cancelSubmitGeometry();
  submitState = { mode: "area", points: [], previewPoint: null };
  if (map.doubleClickZoom) map.doubleClickZoom.disable();
  map.getContainer().classList.add("is-drawing-area");
  toggleSubmitButtons(true);
  setSubmitStatus("Fläche zeichnen: Punkte setzen, dann abschließen oder doppelklicken.");
  // Verzoegert anhaengen, damit der Button-Klick nicht direkt als erster Punkt zaehlt.
  setTimeout(function () {
    if (!submitState) return;
    map.on("click", handleSubmitDrawClick);
    map.on("mousemove", handleSubmitDrawMove);
    map.on("dblclick", handleSubmitDrawDblClick);
  }, 0);
}

function handleSubmitDrawClick(e) {
  if (!submitState) return;
  submitState.points.push(e.latlng);
  renderSubmitPreview();
}

function handleSubmitDrawMove(e) {
  if (!submitState) return;
  submitState.previewPoint = e.latlng;
  renderSubmitPreview();
}

function handleSubmitDrawDblClick(e) {
  if (e && e.originalEvent) L.DomEvent.stop(e.originalEvent);
  finishAreaDrawing();
}

function renderSubmitPreview() {
  const layer = ensureSubmitLayer();
  layer.clearLayers();
  if (!submitState) return;

  const points = submitState.points.slice();
  if (submitState.previewPoint && points.length > 0) points.push(submitState.previewPoint);

  for (const p of submitState.points) {
    L.circleMarker(p, {
      radius: 4, color: "#7a0d0d", fillColor: "#fff", fillOpacity: 1, weight: 2
    }).addTo(layer);
  }
  if (points.length >= 2) {
    L.polyline(points, { color: "#7a0d0d", weight: 2, dashArray: "5 4" }).addTo(layer);
  }
  if (points.length >= 3) {
    L.polygon(points, { color: "#7a0d0d", weight: 1, fillColor: "#e23b3b", fillOpacity: 0.14 }).addTo(layer);
  }
}

function finishAreaDrawing() {
  if (!submitState) return;
  const points = dedupeLatLngs(submitState.points);
  if (points.length < 3) {
    setSubmitStatus("Mindestens drei Punkte erforderlich.");
    return;
  }
  const geometry = latLngsToPolygonGeometry(points);
  stopSubmitGeometry();
  showSubmitForm(geometry);
}

function cancelSubmitGeometry() {
  stopSubmitGeometry();
  setSubmitStatus("");
}

function stopSubmitGeometry() {
  submitState = null;
  if (submitPickHandler) {
    map.off("click", submitPickHandler);
    submitPickHandler = null;
  }
  map.off("click", handleSubmitDrawClick);
  map.off("mousemove", handleSubmitDrawMove);
  map.off("dblclick", handleSubmitDrawDblClick);
  if (map.doubleClickZoom) map.doubleClickZoom.enable();
  map.getContainer().classList.remove("is-drawing-area", "is-picking-location");
  if (submitLayer) submitLayer.clearLayers();
  toggleSubmitButtons(false);
}

async function submitGeocode(query, controlEl) {
  if (!query) {
    setSubmitStatus("Bitte einen Ort oder eine Adresse eingeben.");
    return;
  }
  setSubmitStatus("Suche läuft …");
  try {
    const url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=de&q=" +
      encodeURIComponent(query);
    const res = await fetch(url, { headers: { "Accept": "application/json" } });
    if (!res.ok) throw new Error("Geocoder nicht erreichbar");
    const items = await res.json();
    if (!Array.isArray(items) || items.length === 0) {
      setSubmitStatus("Kein Treffer gefunden.");
      return;
    }
    const hit = items[0];
    const lat = Number(hit.lat);
    const lon = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setSubmitStatus("Treffer ohne gültige Koordinaten.");
      return;
    }
    setSubmitStatus("");
    map.setView([lat, lon], Math.max(map.getZoom(), 13));
    showSubmitForm({ type: "Point", coordinates: [lon, lat] }, hit.display_name || query);
  } catch (e) {
    console.error(e);
    setSubmitStatus("Suche fehlgeschlagen. Bitte später erneut versuchen.");
  }
}

// ---------------------------------------------------------------------------
// Einreichungs-Formular
// ---------------------------------------------------------------------------

function submitGeometryCenter(geometry) {
  if (!geometry) return null;
  if (geometry.type === "Point") {
    return [geometry.coordinates[1], geometry.coordinates[0]];
  }
  return geometryCenter(geometry);
}

function submitFormHost() {
  return (
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.querySelector(".map-embed.is-css-fullscreen") ||
    document.body
  );
}

function showSubmitForm(geometry, prefillName) {
  closeSubmitForm();

  const detectedState = detectFederalStateForGeometry(geometry);
  const selectedStateSlug = detectedState ? detectedState.slug : "";
  const center = submitGeometryCenter(geometry);
  const coordsLabel = center
    ? center[0].toFixed(5) + ", " + center[1].toFixed(5)
    : "–";
  const kindLabel = geometry.type === "Point" ? "Punkt" : "Fläche (Polygon)";

  const modal = document.createElement("div");
  modal.className = "feature-form-backdrop";
  modal.innerHTML =
    '<form class="feature-form" id="submit-form" novalidate>' +
    "<h2>Standort vorschlagen</h2>" +
    '<p class="feature-form-note">Geometrie: ' + escapeHtml(kindLabel) +
    " &middot; Mittelpunkt: " + escapeHtml(coordsLabel) + "</p>" +
    '<label>Name<input name="name" type="text" maxlength="120" value="' +
    escapeAttr(prefillName || "") + '" /></label>' +
    '<label>Kategorie<select name="category">' + buildCategoryOptions("military") + "</select></label>" +
    '<label>Subtyp<select name="subtype">' + buildSubtypeOptions("military_area") + "</select></label>" +
    '<label>Bundesland<select name="bundeslandSlug">' + buildFederalStateOptions(selectedStateSlug) + "</select></label>" +
    '<label>Beschreibung / Hinweis<textarea name="note" maxlength="500" placeholder="z. B. Art der Anlage, Quelle, Sichtbarkeit"></textarea></label>' +
    '<label>Dein Name (optional)<input name="submitterName" type="text" maxlength="120" /></label>' +
    '<label>Deine E-Mail (optional, für Rückfragen)<input name="submitterEmail" type="email" maxlength="160" autocomplete="email" /></label>' +
    // Honeypot gegen Bots (FormSubmit verwirft Einreichungen mit ausgefuelltem _honey).
    '<input type="text" name="_honey" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px;width:1px;height:1px;" aria-hidden="true" />' +
    '<p class="feature-form-note">Bitte nur öffentliche, nicht-operative Informationen eintragen.</p>' +
    '<div class="feature-form-actions">' +
    '<button type="button" class="edit-button" data-form-action="cancel">Abbrechen</button>' +
    '<button type="submit" class="edit-button edit-primary">Absenden</button>' +
    "</div>" +
    "</form>";

  submitFormHost().appendChild(modal);

  const form = modal.querySelector("form");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    sendSubmission(geometry, form);
  });
  modal.addEventListener("click", function (e) {
    if (
      e.target === modal ||
      (e.target.getAttribute && e.target.getAttribute("data-form-action") === "cancel")
    ) {
      closeSubmitForm();
    }
  });

  const nameInput = modal.querySelector('input[name="name"]');
  if (nameInput) nameInput.focus();
}

function closeSubmitForm() {
  const modal = (submitFormHost()).querySelector(".feature-form-backdrop")
    || document.querySelector(".feature-form-backdrop");
  if (modal) modal.remove();
}

// Fertiges, einkopierbares Snippet fuer die Betreiber-Freigabe erzeugen.
function buildHandoverSnippet(geometry, data, center) {
  if (geometry.type === "Point" && center) {
    const entry = {
      name: data.name || "",
      lat: Number(center[0].toFixed(6)),
      lon: Number(center[1].toFixed(6)),
      subtype: data.subtype,
      category: data.category
    };
    return "// points-Eintrag für data/" + (data.bundeslandSlug || "<bundesland>") + "/<datei>.json\n" +
      JSON.stringify(entry, null, 2);
  }
  const feature = {
    type: "Feature",
    properties: {
      name: data.name || "",
      subtype: data.subtype,
      category: data.category,
      bundeslandSlug: data.bundeslandSlug || ""
    },
    geometry: geometry
  };
  return "// GeoJSON-Feature für eine osm_exact_military.geojson-FeatureCollection\n" +
    JSON.stringify(feature, null, 2);
}

async function sendSubmission(geometry, form) {
  const fd = new FormData(form);

  // Honeypot: ausgefuellt => stiller Abbruch (so tun, als sei alles ok).
  if (String(fd.get("_honey") || "").trim()) {
    showSubmitResult(true);
    return;
  }

  const data = {
    name: String(fd.get("name") || "").trim(),
    category: String(fd.get("category") || "military"),
    subtype: String(fd.get("subtype") || "military_area"),
    bundeslandSlug: String(fd.get("bundeslandSlug") || "").trim(),
    note: String(fd.get("note") || "").trim(),
    submitterName: String(fd.get("submitterName") || "").trim(),
    submitterEmail: String(fd.get("submitterEmail") || "").trim()
  };

  const center = submitGeometryCenter(geometry);
  const categoryLabel = (CONFIG.categories[data.category] && CONFIG.categories[data.category].label) || data.category;
  const subtypeLabel = CONFIG.subtypeLabels[data.subtype] || data.subtype;
  const state = findFederalState(data.bundeslandSlug);
  const stateLabel = state ? state.label : "Unbekannt";

  const payload = {
    _subject: CONFIG.submit.subject || "Neuer Standort-Vorschlag",
    _template: "table",
    _captcha: "false",
    "Name": data.name || "(ohne Namen)",
    "Kategorie": categoryLabel,
    "Subtyp": subtypeLabel,
    "Bundesland": stateLabel,
    "Koordinaten (lat, lon)": center ? center[0].toFixed(6) + ", " + center[1].toFixed(6) : "–",
    "Geometrietyp": geometry.type,
    "Beschreibung": data.note || "–",
    "Einreicher": data.submitterName || "(anonym)",
    "Einreicher-E-Mail": data.submitterEmail || "(keine)",
    "Geometrie (GeoJSON)": JSON.stringify(geometry),
    "Übernahme-Snippet": buildHandoverSnippet(geometry, data, center)
  };
  if (data.submitterEmail) payload._replyto = data.submitterEmail;

  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Wird gesendet …";
  }

  try {
    const res = await fetch(CONFIG.submit.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload)
    });
    let ok = res.ok;
    try {
      const json = await res.json();
      if (json && typeof json.success !== "undefined") {
        ok = String(json.success) === "true";
      }
    } catch (_) { /* Antwort ohne JSON – res.ok entscheidet */ }
    showSubmitResult(ok);
  } catch (e) {
    console.error(e);
    showSubmitResult(false);
  }
}

function showSubmitResult(ok) {
  const modal = (submitFormHost()).querySelector(".feature-form-backdrop")
    || document.querySelector(".feature-form-backdrop");
  if (submitLayer) submitLayer.clearLayers();
  if (!modal) return;
  modal.innerHTML =
    '<div class="feature-form">' +
    "<h2>" + (ok ? "Danke!" : "Senden fehlgeschlagen") + "</h2>" +
    '<p class="feature-form-note">' +
    (ok
      ? "Dein Vorschlag wurde übermittelt und erscheint erst nach Prüfung auf der Karte."
      : "Der Vorschlag konnte nicht gesendet werden. Bitte später erneut versuchen.") +
    "</p>" +
    '<div class="feature-form-actions">' +
    '<button type="button" class="edit-button edit-primary" data-form-action="close">Schließen</button>' +
    "</div>" +
    "</div>";
  modal.querySelector('[data-form-action="close"]').addEventListener("click", closeSubmitForm);
}
