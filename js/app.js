/*
 * Hauptlogik: Karte initialisieren, Daten laden, Ebenen aufbauen.
 *
 * Performance-Strategie (wichtig bei > 10.000 Features):
 *   - Heatmap wird sofort nach dem Laden gebaut (nur Array-Ops, < 1 s).
 *   - Vektor-Ebene (turf.buffer-Berechnung) wird LAZY gebaut: erst wenn der
 *     Nutzer auf Detailzoom (>= vectorZoomThreshold) zoomt.
 *   - Der Bau laeuft in Chunks (je CONFIG.vectorBuildChunkSize Features) mit
 *     await-Pausen dazwischen, damit der Browser reaktionsfaehig bleibt.
 *   - Fertige Puffer werden am Feature gecacht (_buffer), sodass Rebuilds
 *     nach einem Filter-Toggle nur neue Features neu berechnen muessen.
 */

let map;
let heatLayer       = null;
let markerLayer     = null; // Kreis-Marker für Überblick (zoom < vectorZoomThreshold)
let vectorLayer     = null;
let legendControl   = null;
let filterControl   = null;
let allFeatures     = [];
let displayedFeatures = [];

// Zustand des Vektor-Layer-Builds
let vectorLayerReady    = false; // true: Layer ist vollstaendig gebaut
let vectorLayerBuilding = false; // true: Build laeuft gerade (async)
let vectorBuildAbort    = false; // true: laufenden Build abbrechen (bei Filter-Reset)

// Steuert, ob kleine Infrastruktur-Anlagen (Flaeche <= Schwellwert) eingeblendet sind.
let showSmallInfrastructure = false;
let activeTargetGroup = "all";

document.addEventListener("DOMContentLoaded", init);

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

async function init() {
  map = L.map("map", {
    center:      CONFIG.map.center,
    zoom:        CONFIG.map.zoom,
    minZoom:     CONFIG.map.minZoom,
    maxZoom:     CONFIG.map.maxZoom,
    preferCanvas: CONFIG.map.preferCanvas,
    zoomControl: true
  });

  L.tileLayer(CONFIG.tiles.url, {
    attribution: CONFIG.tiles.attribution,
    maxZoom:     CONFIG.tiles.maxZoom
  }).addTo(map);

  setStatus("Daten werden geladen …");

  // Progressive Heatmap: wird nach jeder geladenen Quelldatei sofort aktualisiert.
  // Kleine Infrastruktur-Features (_small=true) haben eine Bounds-Flaechenschaetzung
  // als _area und kein vollstaendiges Polygon – spart ~80 % Speicher und Kopierzeit.
  function onSourceProgress(feats, loaded, total) {
    allFeatures = feats;
    applyDisplayFilter();
    buildMarkerLayer(displayedFeatures);
    buildHeatmap(displayedFeatures);
    if (map.getZoom() < CONFIG.vectorZoomThreshold) {
      if (markerLayer && !map.hasLayer(markerLayer)) markerLayer.addTo(map);
      if (heatLayer   && !map.hasLayer(heatLayer))   heatLayer.addTo(map);
    }
    updateLegend();
    setStatus("Lade Daten … " + loaded + " / " + total + " Quellen");
  }

  let result;
  try {
    result = await loadAllFeatures(onSourceProgress);
  } catch (e) {
    console.error(e);
    setStatus(
      "Fehler beim Laden der Daten: " + e.message +
      " — Wird die Seite ueber einen lokalen Server (http://) geoeffnet?",
      true
    );
    return;
  }

  allFeatures = result.features;
  const errors = result.errors;

  if (allFeatures.length === 0) {
    setStatus(
      "Keine Daten gefunden. Bitte data/sources.json und die Datendateien pruefen." +
      (errors.length ? " (" + errors.length + " Quelle(n) mit Fehler)" : ""),
      true
    );
    return;
  }

  // Flaechenberechnung mit turf.area() nur fuer grosse Features (haben echte Polygone).
  // Kleine Features (_small=true) behalten die Bounds-Schaetzung.
  setStatus("Flächen werden berechnet …");
  await computeAreasAsync(allFeatures);

  applyDisplayFilter();
  addFilterControl();
  buildMarkerLayer(displayedFeatures);
  buildHeatmap(displayedFeatures);
  updateLayerVisibility();
  map.on("zoomend", handleZoom);
  addLegend();
  setStatus("");

  if (errors.length) {
    console.warn(errors.length + " Quelle(n) konnten nicht geladen werden.", errors);
  }
}

// ---------------------------------------------------------------------------
// Zoom-Handler
// ---------------------------------------------------------------------------

async function handleZoom() {
  // Beim ersten Hineingzoomen Vektor-Layer starten (falls noch nicht bereit).
  if (
    map.getZoom() >= CONFIG.vectorZoomThreshold &&
    !vectorLayerReady &&
    !vectorLayerBuilding
  ) {
    await buildVectorLayerAsync(displayedFeatures);
  }
  updateLayerVisibility();
}

// ---------------------------------------------------------------------------
// Heatmap  (synchron, sehr schnell)
// ---------------------------------------------------------------------------

function buildHeatmap(features) {
  if (heatLayer && map.hasLayer(heatLayer)) map.removeLayer(heatLayer);

  const maxArea = Math.max(1, ...features.map((f) => f._area || 0));
  const heatPoints = features.map((f) => {
    const a = f._area || 0;
    const intensity = a > 0 ? Math.max(0.3, Math.sqrt(a) / Math.sqrt(maxArea)) : 0.5;
    return [f.center[0], f.center[1], intensity];
  });

  if (typeof L.heatLayer === "function") {
    heatLayer = L.heatLayer(heatPoints, {
      radius:     CONFIG.heat.radius,
      blur:       CONFIG.heat.blur,
      minOpacity: CONFIG.heat.minOpacity,
      max:        CONFIG.heat.max,
      gradient:   CONFIG.heat.gradient
    });
  } else {
    console.warn("Leaflet.heat nicht geladen – Heatmap deaktiviert.");
  }
}

// ---------------------------------------------------------------------------
// Marker-Layer  (synchron, Kreis-Marker fuer Ueberblick-Zoom)
// ---------------------------------------------------------------------------

function buildMarkerLayer(features) {
  if (markerLayer && map.hasLayer(markerLayer)) map.removeLayer(markerLayer);
  markerLayer = L.layerGroup();

  for (const f of features) {
    const style = CONFIG.categories[f.category] || CONFIG.fallbackCategory;
    const isMilitary = f.category === "military" || f.category === "defense_industry";
    const radius = isMilitary ? 7 : 5;
    const marker = L.circleMarker([f.center[0], f.center[1]], {
      radius:      radius,
      color:       style.zoneColor,
      weight:      isMilitary ? 2 : 1,
      fillColor:   style.zoneFill,
      fillOpacity: isMilitary ? 0.85 : 0.65
    });
    marker.bindPopup(buildPopup(f), { maxWidth: 320 });
    marker.addTo(markerLayer);
  }
}

// ---------------------------------------------------------------------------
// Vektor-Layer  (asynchron, in Chunks, lazy)
// ---------------------------------------------------------------------------

async function buildVectorLayerAsync(features) {
  vectorLayerBuilding = true;
  vectorLayerReady    = false;
  vectorBuildAbort    = false;

  // Alten Layer entfernen
  if (vectorLayer && map.hasLayer(vectorLayer)) map.removeLayer(vectorLayer);
  vectorLayer = L.layerGroup();

  const CHUNK = CONFIG.vectorBuildChunkSize || 100;
  const total = features.length;

  for (let i = 0; i < total; i += CHUNK) {
    if (vectorBuildAbort) {
      vectorLayerBuilding = false;
      return;
    }

    const chunk = features.slice(i, Math.min(i + CHUNK, total));
    for (const f of chunk) {
      addFeatureToVectorLayer(f);
    }

    // Fortschritt anzeigen und Event-Loop freigeben
    const pct = Math.round(Math.min(i + CHUNK, total) / total * 100);
    setStatus(
      "Gefahrenzonen werden berechnet … " +
      Math.min(i + CHUNK, total) + " / " + total +
      " (" + pct + " %)"
    );
    await yieldToUI();
  }

  vectorLayerBuilding = false;
  vectorLayerReady    = true;
  setStatus("");

  // Jetzt Layer einblenden, falls wir noch in der Detailansicht sind
  if (map.getZoom() >= CONFIG.vectorZoomThreshold) {
    if (heatLayer && map.hasLayer(heatLayer)) map.removeLayer(heatLayer);
    vectorLayer.addTo(map);
    updateZoomHint(true);
  }

  updateLegend();
}

function addFeatureToVectorLayer(f) {
  const style = CONFIG.categories[f.category] || CONFIG.fallbackCategory;
  const parts = [];

  // Puffer (gecacht am Feature-Objekt); bei 0 m keinen Puffer zeichnen
  if (!f._buffer && f.riskRadiusMeters > 0) {
    f._buffer = bufferGeometry(f.geometry, f.riskRadiusMeters / 1000);
  }
  if (f._buffer) {
    parts.push(
      L.geoJSON(f._buffer, {
        style: {
          color:       style.zoneColor,
          weight:      1,
          fillColor:   style.zoneFill,
          fillOpacity: style.zoneFillOpacity
        }
      })
    );
  }

  // Anlagengrenze (nur Kontur fuer Flaechen)
  if (f.geometry.type !== "Point") {
    parts.push(
      L.geoJSON(f.geometry, {
        style: {
          color:     style.outlineColor,
          weight:    1.5,
          fill:      false,
          dashArray: "4 3"
        }
      })
    );
  }

  if (parts.length === 0) return;
  const group = L.featureGroup(parts);
  group.bindPopup(buildPopup(f), { maxWidth: 320 });
  group.addTo(vectorLayer);
}

// ---------------------------------------------------------------------------
// Flaechen-Vorausberechnung (async, in Chunks)
// ---------------------------------------------------------------------------

async function computeAreasAsync(features) {
  const CHUNK = 500;
  for (let i = 0; i < features.length; i += CHUNK) {
    const chunk = features.slice(i, Math.min(i + CHUNK, features.length));
    for (const f of chunk) {
      // Kleine Features haben kein echtes Polygon – Bounds-Schaetzung beibehalten.
      // Grosse Features (Polygon/MultiPolygon) mit turf.area() verfeinern.
      if (!f._small && f._area === null && f.geometry.type !== "Point") {
        f._area = geometryAreaSqm(f.geometry);
      }
      if (f._area === null) f._area = 0;
    }
    await yieldToUI();
  }
}

// ---------------------------------------------------------------------------
// Filter
// ---------------------------------------------------------------------------

function applyDisplayFilter() {
  const threshold = CONFIG.smallInfrastructureThresholdSqm;
  displayedFeatures = allFeatures.filter((f) => {
    if (!matchesActiveTargetGroup(f)) return false;
    if (f.category !== "infrastructure") return true; // Militaer o. a. immer zeigen
    if ((f._area || 0) > threshold)       return true; // grosse Anlage immer zeigen
    return showSmallInfrastructure;                    // kleine nur wenn Option aktiv
  });
}

function matchesActiveTargetGroup(f) {
  const groups = CONFIG.targetGroups || {};
  const group = groups[activeTargetGroup] || groups.all;
  if (!group || !Array.isArray(group.categories)) return true;
  return group.categories.indexOf(f.category) !== -1;
}

// Gibt true zurueck, wenn eine Infrastruktur-Anlage als "klein" gilt.
function isSmallInfrastructure(f) {
  return (
    f &&
    f.category === "infrastructure" &&
    (f._area || 0) <= CONFIG.smallInfrastructureThresholdSqm
  );
}

async function rebuildDisplayLayers() {
  // Laufenden Vektor-Build abbrechen
  if (vectorLayerBuilding) {
    vectorBuildAbort = true;
    // Kurz warten, bis der laufende Chunk abbricht
    await yieldToUI();
    await yieldToUI();
  }
  vectorLayerReady    = false;
  vectorLayerBuilding = false;

  applyDisplayFilter();
  buildMarkerLayer(displayedFeatures);
  buildHeatmap(displayedFeatures);
  updateLayerVisibility();
  updateLegend();

  // Wenn wir schon in der Detailansicht sind, sofort neu bauen
  if (map.getZoom() >= CONFIG.vectorZoomThreshold) {
    await buildVectorLayerAsync(displayedFeatures);
  }
}

// ---------------------------------------------------------------------------
// Layer-Sichtbarkeit
// ---------------------------------------------------------------------------

function updateLayerVisibility() {
  const detailed = map.getZoom() >= CONFIG.vectorZoomThreshold;

  if (detailed) {
    // Detailansicht: Polygone zeigen, Heatmap + Marker ausblenden
    if (heatLayer   && map.hasLayer(heatLayer))   map.removeLayer(heatLayer);
    if (markerLayer && map.hasLayer(markerLayer)) map.removeLayer(markerLayer);
    if (vectorLayerReady && vectorLayer && !map.hasLayer(vectorLayer)) {
      vectorLayer.addTo(map);
    }
  } else {
    // Ueberblick: Heatmap + Kreis-Marker, kein Vektorlayer
    if (vectorLayer && map.hasLayer(vectorLayer)) map.removeLayer(vectorLayer);
    if (heatLayer   && !map.hasLayer(heatLayer))   heatLayer.addTo(map);
    if (markerLayer && !map.hasLayer(markerLayer)) markerLayer.addTo(map);
  }

  updateZoomHint(detailed && vectorLayerReady);
}

function updateZoomHint(showDetail) {
  const hint = document.getElementById("zoom-hint");
  if (!hint) return;
  if (showDetail) {
    hint.textContent = "Detailansicht: Anlagengrenzen – reinzoomen für genaue Konturen";
  } else if (map.getZoom() >= CONFIG.vectorZoomThreshold && vectorLayerBuilding) {
    hint.textContent = "Anlagengrenzen werden berechnet …";
  } else {
    hint.textContent =
      "Überblick: rote Punkte = Militäranlagen – auf ~15 km reinzoomen für Umrisse";
  }
}

// ---------------------------------------------------------------------------
// Popup
// ---------------------------------------------------------------------------

function buildPopup(f) {
  const cat     = CONFIG.categories[f.category] || CONFIG.fallbackCategory;
  const subtype = f.subtype ? CONFIG.subtypeLabels[f.subtype] || f.subtype : null;
  const t       = f.tags || {};

  const rows = [];
  rows.push(
    '<div class="popup-type">' + escapeHtml(cat.label) +
    (subtype ? " · " + escapeHtml(subtype) : "") + "</div>"
  );
  if (f.name) {
    rows.push('<div class="popup-title">' + escapeHtml(f.name) + "</div>");
  }

  const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
  const city   = [t["addr:postcode"], t["addr:city"]].filter(Boolean).join(" ");
  const addr   = [street, city].filter(Boolean).join(", ");
  if (addr) rows.push('<div class="popup-row">📍 ' + escapeHtml(addr) + "</div>");

  const detail = publicTagDetail(t);
  if (detail) rows.push('<div class="popup-row">' + escapeHtml(detail) + "</div>");

  if (f.riskRadiusMeters > 0) {
    rows.push(
      '<div class="popup-row">⚠️ Gefahrenzone: ' +
      Math.round(f.riskRadiusMeters) + " m Puffer um die Anlage</div>"
    );
  }

  const wiki = wikipediaUrl(t.wikipedia);
  if (wiki) {
    rows.push(
      '<div class="popup-row"><a href="' + wiki +
      '" target="_blank" rel="noopener">Wikipedia ↗</a></div>'
    );
  }
  if (t.website) {
    rows.push(
      '<div class="popup-row"><a href="' + escapeAttr(t.website) +
      '" target="_blank" rel="noopener">Website ↗</a></div>'
    );
  }
  rows.push('<div class="popup-source">Quelle: ' + escapeHtml(f.sourceLabel) + "</div>");

  return rows.join("");
}

function unnamedFeatureTitle(cat, subtype, tags) {
  const label = subtype || cat.label;
  const t = tags || {};
  const text = [
    t.description,
    t["description:de"],
    t.designation,
    t.note,
    t.operator
  ].filter(Boolean).join(" ");

  if (/munitionsdepot|munitionslager/i.test(text)) return "Munitionsdepot";
  if (/treibstoff|betriebsstoff|tanklager|fuel/i.test(text)) return "Treibstofflager";
  if (/radar|funk|fernmeld|technischer zug/i.test(text)) return "Radar- / Funkanlage";
  if (/schieß|schiess/i.test(text)) return "Schießanlage";
  if (/übungsplatz|uebungsplatz/i.test(text)) return "Übungsplatz";

  return "Unbenannte " + label.toLowerCase();
}

function publicTagDetail(tags) {
  const t = tags || {};
  const value =
    t.description ||
    t["description:de"] ||
    t.designation ||
    t.operator ||
    t.note;
  if (!value) return null;
  return "OSM-Hinweis: " + value;
}

function wikipediaUrl(value) {
  if (!value || typeof value !== "string") return null;
  const m = value.match(/^([a-z]{2,3}):(.+)$/);
  if (!m) return null;
  const lang  = m[1];
  const title = m[2].trim().replace(/ /g, "_");
  return "https://" + lang + ".wikipedia.org/wiki/" +
    encodeURIComponent(title).replace(/%2F/g, "/");
}

// ---------------------------------------------------------------------------
// Filter-Control
// ---------------------------------------------------------------------------

function addFilterControl() {
  filterControl = L.control({ position: "topright" });
  filterControl.onAdd = function () {
    const div = L.DomUtil.create("div", "filter-control");
    div.innerHTML =
      '<div class="filter-title">Anzeigen</div>' +
      buildTargetGroupControl() +
      '<label class="filter-control-label">' +
      '<input id="small-infrastructure-toggle" type="checkbox" />' +
      "<span>Kleine Infrastruktur-Anlagen anzeigen<br>" +
      '<span class="filter-note">(&lt; ' +
      CONFIG.smallInfrastructureThresholdSqm +
      " m² Grundfläche)</span></span>" +
      "</label>";

    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);

    const input = div.querySelector("#small-infrastructure-toggle");
    input.checked = showSmallInfrastructure;
    input.addEventListener("change", function () {
      showSmallInfrastructure = input.checked;
      rebuildDisplayLayers();
    });

    const groupInputs = div.querySelectorAll('input[name="target-group"]');
    groupInputs.forEach((groupInput) => {
      groupInput.addEventListener("change", function () {
        activeTargetGroup = groupInput.value;
        rebuildDisplayLayers();
      });
    });

    return div;
  };
  filterControl.addTo(map);
}

function buildTargetGroupControl() {
  const groups = CONFIG.targetGroups || {};
  const order = ["all", "military", "power", "transport"];
  let html = '<div class="filter-segments" role="radiogroup" aria-label="Zieltyp">';

  for (const key of order) {
    const group = groups[key];
    if (!group) continue;
    html +=
      '<label class="filter-segment">' +
      '<input type="radio" name="target-group" value="' +
      escapeAttr(key) +
      '"' +
      (key === activeTargetGroup ? " checked" : "") +
      " />" +
      "<span>" +
      escapeHtml(group.label) +
      "</span>" +
      "</label>";
  }

  html += "</div>";
  return html;
}

// ---------------------------------------------------------------------------
// Legende
// ---------------------------------------------------------------------------

function addLegend() {
  legendControl = L.control({ position: "bottomright" });
  legendControl.onAdd = function () {
    const div = L.DomUtil.create("div", "legend");
    updateLegendHtml(div);
    return div;
  };
  legendControl.addTo(map);
}

function updateLegend() {
  const div = document.querySelector(".legend");
  if (div) updateLegendHtml(div);
}

function updateLegendHtml(div) {
  const usedCats   = Array.from(new Set(displayedFeatures.map((f) => f.category)));
  const hiddenCount = showSmallInfrastructure
    ? 0
    : allFeatures.filter((f) => isSmallInfrastructure(f) && matchesActiveTargetGroup(f)).length;
  const groupLabel =
    CONFIG.targetGroups &&
    CONFIG.targetGroups[activeTargetGroup] &&
    CONFIG.targetGroups[activeTargetGroup].label;

  let html = "<h4>Legende</h4>";

  if (groupLabel && activeTargetGroup !== "all") {
    html +=
      '<div class="legend-row legend-count">Filter: ' +
      escapeHtml(groupLabel) +
      "</div>";
  }

  for (const catKey of usedCats) {
    const cat = CONFIG.categories[catKey] || CONFIG.fallbackCategory;
    html +=
      '<div class="legend-row">' +
      '<span class="legend-swatch" style="background:' + cat.zoneFill +
      ";border-color:" + cat.zoneColor + '"></span>' +
      escapeHtml(cat.label) + "</div>";
  }

  html +=
    '<div class="legend-row legend-note">Gefüllte Fläche = Gefahrenzone (Puffer je Kategorie)</div>' +
    '<div class="legend-row legend-note">Gestrichelte Linie = Anlagengrenze</div>' +
    '<div class="legend-row legend-note">Heatmap = Risiko-Überblick (weit herausgezoomt)</div>' +
    '<div class="legend-row legend-count">' + displayedFeatures.length +
    " Objekt(e) angezeigt</div>";

  if (hiddenCount > 0) {
    html +=
      '<div class="legend-row legend-count">' + hiddenCount +
      " kleine Infrastruktur-Anlage(n) ausgeblendet<br>" +
      '<span style="font-size:0.68rem">(Checkbox oben rechts zum Einblenden)</span></div>';
  }

  div.innerHTML = html;
}

// ---------------------------------------------------------------------------
// Helfer
// ---------------------------------------------------------------------------

function yieldToUI() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function setStatus(text, isError) {
  const el = document.getElementById("status");
  if (!el) return;
  if (!text) { el.style.display = "none"; return; }
  el.style.display = "block";
  el.textContent = text;
  el.classList.toggle("status-error", !!isError);
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, "&#39;");
}
