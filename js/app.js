/*
 * Hauptlogik: Karte initialisieren, Daten laden, Ebenen aufbauen
 * (Heatmap-Ueberblick + Vektor-Detailebene) und zoom-abhaengig umschalten.
 */

let map;
let heatLayer = null;
let vectorLayer = null;

document.addEventListener("DOMContentLoaded", init);

async function init() {
  map = L.map("map", {
    center: CONFIG.map.center,
    zoom: CONFIG.map.zoom,
    minZoom: CONFIG.map.minZoom,
    maxZoom: CONFIG.map.maxZoom,
    preferCanvas: CONFIG.map.preferCanvas,
    zoomControl: true
  });

  L.tileLayer(CONFIG.tiles.url, {
    attribution: CONFIG.tiles.attribution,
    maxZoom: CONFIG.tiles.maxZoom
  }).addTo(map);

  setStatus("Daten werden geladen …");

  let result;
  try {
    result = await loadAllFeatures();
  } catch (e) {
    console.error(e);
    setStatus(
      "Fehler beim Laden der Daten: " +
        e.message +
        " — Wird die Seite ueber einen lokalen Server (http://) geoeffnet?",
      true
    );
    return;
  }

  const { features, errors } = result;

  if (features.length === 0) {
    setStatus(
      "Keine Daten gefunden. Bitte data/sources.json und die Datendateien pruefen." +
        (errors.length ? " (" + errors.length + " Quelle(n) mit Fehler)" : ""),
      true
    );
    return;
  }

  buildLayers(features);
  updateLayerVisibility();
  map.on("zoomend", updateLayerVisibility);

  addLegend(features);
  setStatus(""); // Status ausblenden

  if (errors.length) {
    console.warn(errors.length + " Quelle(n) konnten nicht geladen werden.", errors);
  }
}

// Baut Heatmap- und Vektor-Ebene aus den Features.
function buildLayers(features) {
  // --- Puffer + Flaeche je Feature vorab berechnen ---
  for (const f of features) {
    f._buffer = bufferGeometry(f.geometry, f.riskRadiusMeters / 1000);
    f._area = geometryAreaSqm(f.geometry);
  }

  // --- Heatmap ---
  const maxArea = Math.max(1, ...features.map((f) => f._area || 0));
  const heatPoints = features.map((f) => {
    const a = f._area || 0;
    // Flaechen-gewichtete Intensitaet; reine Punkte (Flaeche 0) bekommen Mittelwert.
    const intensity =
      a > 0 ? Math.max(0.3, Math.sqrt(a) / Math.sqrt(maxArea)) : 0.5;
    return [f.center[0], f.center[1], intensity];
  });

  if (typeof L.heatLayer === "function") {
    heatLayer = L.heatLayer(heatPoints, {
      radius: CONFIG.heat.radius,
      blur: CONFIG.heat.blur,
      minOpacity: CONFIG.heat.minOpacity,
      max: CONFIG.heat.max,
      gradient: CONFIG.heat.gradient
    });
  } else {
    console.warn("Leaflet.heat nicht geladen – Heatmap deaktiviert.");
  }

  // --- Vektor-Ebene (Pufferflaeche + Anlagenkontur) ---
  vectorLayer = L.layerGroup();

  for (const f of features) {
    const style = CONFIG.categories[f.category] || CONFIG.fallbackCategory;
    const parts = [];

    // Gefahrenzone (1-km-Puffer)
    if (f._buffer) {
      parts.push(
        L.geoJSON(f._buffer, {
          style: {
            color: style.zoneColor,
            weight: 1,
            fillColor: style.zoneFill,
            fillOpacity: style.zoneFillOpacity
          }
        })
      );
    }

    // Eigentliche Anlagengrenze (nur Kontur, fuer Polygone/MultiPolygone)
    if (f.geometry.type !== "Point") {
      parts.push(
        L.geoJSON(f.geometry, {
          style: {
            color: style.outlineColor,
            weight: 1.5,
            fill: false,
            dashArray: "4 3"
          }
        })
      );
    }

    if (parts.length === 0) continue;
    const group = L.featureGroup(parts);
    group.bindPopup(buildPopup(f), { maxWidth: 320 });
    group.addTo(vectorLayer);
  }
}

// Schaltet je nach Zoomstufe zwischen Heatmap und Vektor-Detailebene um.
function updateLayerVisibility() {
  const detailed = map.getZoom() >= CONFIG.vectorZoomThreshold;

  if (detailed) {
    if (heatLayer && map.hasLayer(heatLayer)) map.removeLayer(heatLayer);
    if (vectorLayer && !map.hasLayer(vectorLayer)) vectorLayer.addTo(map);
  } else {
    if (vectorLayer && map.hasLayer(vectorLayer)) map.removeLayer(vectorLayer);
    if (heatLayer && !map.hasLayer(heatLayer)) heatLayer.addTo(map);
  }

  const hint = document.getElementById("zoom-hint");
  if (hint) {
    hint.textContent = detailed
      ? "Detailansicht: Gefahrenzonen (1-km-Puffer) und Anlagengrenzen"
      : "Überblick: rote Flächen zeigen Risiko-Schwerpunkte – hineinzoomen für Details";
  }
}

// Erzeugt den Popup-Inhalt fuer eine Anlage.
function buildPopup(f) {
  const cat = CONFIG.categories[f.category] || CONFIG.fallbackCategory;
  const subtype = f.subtype ? CONFIG.subtypeLabels[f.subtype] || f.subtype : null;
  const name = f.name || "Unbenannte " + cat.label.toLowerCase();
  const t = f.tags || {};

  const rows = [];
  rows.push('<div class="popup-type">' + escapeHtml(cat.label) + (subtype ? " · " + escapeHtml(subtype) : "") + "</div>");
  rows.push('<div class="popup-title">' + escapeHtml(name) + "</div>");

  // Adresse
  const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
  const city = [t["addr:postcode"], t["addr:city"]].filter(Boolean).join(" ");
  const addr = [street, city].filter(Boolean).join(", ");
  if (addr) rows.push('<div class="popup-row">📍 ' + escapeHtml(addr) + "</div>");

  rows.push(
    '<div class="popup-row">⚠️ Gefahrenzone: ' +
      Math.round(f.riskRadiusMeters) +
      " m Puffer um die Anlage</div>"
  );

  // Wikipedia
  const wiki = wikipediaUrl(t.wikipedia);
  if (wiki) {
    rows.push('<div class="popup-row"><a href="' + wiki + '" target="_blank" rel="noopener">Wikipedia ↗</a></div>');
  }
  // Website
  if (t.website) {
    rows.push('<div class="popup-row"><a href="' + escapeAttr(t.website) + '" target="_blank" rel="noopener">Website ↗</a></div>');
  }

  rows.push('<div class="popup-source">Quelle: ' + escapeHtml(f.sourceLabel) + "</div>");

  return rows.join("");
}

// "de:Titel (Zusatz)" -> https://de.wikipedia.org/wiki/Titel_(Zusatz)
function wikipediaUrl(value) {
  if (!value || typeof value !== "string") return null;
  const m = value.match(/^([a-z]{2,3}):(.+)$/);
  if (!m) return null;
  const lang = m[1];
  const title = m[2].trim().replace(/ /g, "_");
  return "https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(title).replace(/%2F/g, "/");
}

// Legende aus den tatsaechlich geladenen Kategorien aufbauen.
function addLegend(features) {
  const usedCats = Array.from(new Set(features.map((f) => f.category)));

  const legend = L.control({ position: "bottomright" });
  legend.onAdd = function () {
    const div = L.DomUtil.create("div", "legend");
    let html = "<h4>Legende</h4>";

    for (const catKey of usedCats) {
      const cat = CONFIG.categories[catKey] || CONFIG.fallbackCategory;
      html +=
        '<div class="legend-row">' +
        '<span class="legend-swatch" style="background:' +
        cat.zoneFill +
        ";border-color:" +
        cat.zoneColor +
        '"></span>' +
        escapeHtml(cat.label) +
        "</div>";
    }

    html +=
      '<div class="legend-row legend-note">Gefüllte Fläche = 1-km-Gefahrenzone</div>' +
      '<div class="legend-row legend-note">Gestrichelte Linie = Anlagengrenze</div>' +
      '<div class="legend-row legend-note">Heatmap = Risiko-Überblick (weit herausgezoomt)</div>' +
      '<div class="legend-row legend-count">' +
      features.length +
      " Objekt(e) geladen</div>";

    div.innerHTML = html;
    return div;
  };
  legend.addTo(map);
}

// --- kleine Helfer ---
function setStatus(text, isError) {
  const el = document.getElementById("status");
  if (!el) return;
  if (!text) {
    el.style.display = "none";
    return;
  }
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
