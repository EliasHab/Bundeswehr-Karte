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
let filterControl   = null;
let editControl     = null;
let searchControl   = null;
let baseLayerControl = null;
let drawingLayer    = null;
let analysisLayer   = null;
let allFeatures     = [];
let displayedFeatures = [];
let localFeatures   = [];

// Zustand des Vektor-Layer-Builds
let vectorLayerReady    = false; // true: Layer ist vollstaendig gebaut
let vectorLayerBuilding = false; // true: Build laeuft gerade (async)
let vectorBuildAbort    = false; // true: laufenden Build abbrechen (bei Filter-Reset)

// Steuert, ob kleine Infrastruktur-Anlagen (Flaeche <= Schwellwert) eingeblendet sind.
let activeMilitarySubtypeFilter = "all";
let activeBaseLayerKey = "standard";
let activeBaseLayer = null;
let labelOverlay = null; // transparente Ortsnamen-Beschriftung (nur ueber dem Satellit-Layer)
let nearbyPickHandler = null;

const LOCAL_FEATURES_STORAGE_KEY = "riskManager.localMilitaryAreas.v1";
let editModeActive = false;
let drawingState   = null;

const FEDERAL_STATES = [
  { slug: "berlin", label: "Berlin", boxes: [[52.33, 13.08, 52.68, 13.77]] },
  { slug: "bremen", label: "Bremen", boxes: [[52.99, 8.45, 53.20, 8.99], [53.48, 8.48, 53.65, 8.65]] },
  { slug: "hamburg", label: "Hamburg", boxes: [[53.39, 9.73, 53.74, 10.33]] },
  { slug: "saarland", label: "Saarland", boxes: [[49.10, 6.35, 49.65, 7.40]] },
  { slug: "baden-wuerttemberg", label: "Baden-Württemberg", boxes: [[47.50, 7.45, 49.85, 10.60]] },
  { slug: "bayern", label: "Bayern", boxes: [[47.20, 8.85, 50.60, 13.90]] },
  { slug: "brandenburg", label: "Brandenburg", boxes: [[51.35, 11.20, 53.57, 14.80]] },
  { slug: "hessen", label: "Hessen", boxes: [[49.39, 7.77, 51.66, 10.24]] },
  { slug: "mecklenburg-vorpommern", label: "Mecklenburg-Vorpommern", boxes: [[53.10, 10.60, 54.70, 14.50]] },
  { slug: "niedersachsen", label: "Niedersachsen", boxes: [[51.30, 6.60, 54.10, 11.70]] },
  { slug: "nordrhein-westfalen", label: "Nordrhein-Westfalen", boxes: [[50.30, 5.80, 52.60, 9.50]] },
  { slug: "rheinland-pfalz", label: "Rheinland-Pfalz", boxes: [[48.90, 6.10, 50.95, 8.55]] },
  { slug: "sachsen", label: "Sachsen", boxes: [[50.17, 11.80, 51.70, 15.05]] },
  { slug: "sachsen-anhalt", label: "Sachsen-Anhalt", boxes: [[50.90, 10.50, 53.10, 13.20]] },
  { slug: "schleswig-holstein", label: "Schleswig-Holstein", boxes: [[53.35, 7.85, 55.10, 11.35]] },
  { slug: "thueringen", label: "Thüringen", boxes: [[50.20, 9.85, 51.65, 12.65]] }
];

document.addEventListener("DOMContentLoaded", init);

// ---------------------------------------------------------------------------
// Kartenhintergruende
// ---------------------------------------------------------------------------

function addBaseLayerControl() {
  const configs = CONFIG.baseLayers || {
    standard: Object.assign({ label: "Standard" }, CONFIG.tiles)
  };
  const layers = {};

  Object.keys(configs).forEach((key) => {
    const item = configs[key];
    const layer = L.tileLayer(item.url, {
      attribution: item.attribution,
      maxZoom: item.maxZoom || CONFIG.tiles.maxZoom
    });
    layers[item.label || key] = layer;
    if (key === activeBaseLayerKey) activeBaseLayer = layer;
  });

  if (!activeBaseLayer) {
    const firstKey = Object.keys(configs)[0];
    activeBaseLayerKey = firstKey;
    activeBaseLayer = layers[configs[firstKey].label || firstKey];
  }

  activeBaseLayer.addTo(map);

  // Transparente Beschriftung (Esri-Referenzlayer) – wie bei Google-Maps
  // Hybrid-Ansicht ueber den Satellitenkacheln. Esri liegt auf demselben Host
  // wie der Satellit (server.arcgisonline.com), wird daher auch dann geladen,
  // wenn Tracking-Blocker andere Kachelanbieter (z. B. CartoDB) blockieren.
  // Zwei Referenzlayer: Orts-/Grenznamen + Strassenbeschriftung. Hoher zIndex,
  // damit die Labels ueber dem Basis-Layer liegen.
  const labelTileOptions = {
    attribution:
      'Beschriftung &copy; <a href="https://www.esri.com">Esri</a> und weitere',
    maxZoom: CONFIG.tiles.maxZoom
  };
  labelOverlay = L.layerGroup([
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      Object.assign({ zIndex: 400 }, labelTileOptions)
    ),
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
      Object.assign({ zIndex: 401 }, labelTileOptions)
    )
  ]);

  baseLayerControl = L.control.layers(layers, null, {
    position: "topright",
    collapsed: true
  });
  baseLayerControl.addTo(map);

  updateLabelOverlay();

  map.on("baselayerchange", function (e) {
    const foundKey = Object.keys(configs).find((key) => (configs[key].label || key) === e.name);
    if (foundKey) activeBaseLayerKey = foundKey;
    updateLabelOverlay();
  });
}

// Beschriftungs-Overlay nur einblenden, wenn der Satellit-Layer aktiv ist.
function updateLabelOverlay() {
  if (!labelOverlay) return;
  if (activeBaseLayerKey === "satellite") {
    if (!map.hasLayer(labelOverlay)) labelOverlay.addTo(map);
  } else {
    if (map.hasLayer(labelOverlay)) map.removeLayer(labelOverlay);
  }
}

// ---------------------------------------------------------------------------
// Mobile Bedienpanels (Standort / Anlagentyp / Eigene Gebiete)
// ---------------------------------------------------------------------------
// Auf schmalen Bildschirmen verdecken die ausgeklappten Panels die Karte.
// Daher werden sie hier zu antippbaren Titelleisten eingeklappt: tippen klappt
// auf, immer nur ein Panel gleichzeitig. Auf Desktop bleibt alles unveraendert.
// Der Klick-Listener haengt am dauerhaften Control-Container, ueberlebt also
// das innerHTML-Neuaufbauen des Bearbeiten-Panels.

function setupMobileControlPanels() {
  const defs = [
    { sel: ".search-control", titleSel: ".tool-title" },
    { sel: ".filter-control", titleSel: ".filter-title" },
    { sel: ".edit-control",   titleSel: ".edit-title" },
    { sel: ".submit-control", titleSel: ".submit-title" }
  ];

  function eachControl(fn) {
    defs.forEach((d) => {
      const el = document.querySelector(d.sel);
      if (el) fn(el, d);
    });
  }

  function setCollapsed(el, collapsed) {
    el.classList.toggle("is-collapsed", collapsed);
  }

  eachControl((el, d) => {
    el.classList.add("is-collapsible");
    if (!el._collapsibleWired) {
      setCollapsed(el, true);
      el.addEventListener("click", function (e) {
        if (!e.target.closest(d.titleSel)) return;
        const willOpen = el.classList.contains("is-collapsed");
        if (willOpen) {
          eachControl((other) => { if (other !== el) setCollapsed(other, true); });
        }
        setCollapsed(el, !willOpen);
      });
      el._collapsibleWired = true;
    }
  });
}

// ---------------------------------------------------------------------------
// Vollbild-Umschalter (Fullscreen API auf .map-embed)
// ---------------------------------------------------------------------------

function moveSidebarControls(toSidebar) {
  const sidebar = document.getElementById("map-sidebar");
  if (!sidebar) return;
  const searchEl = document.querySelector(".search-control");
  const filterEl = document.querySelector(".filter-control");
  const submitEl = document.querySelector(".submit-control");
  if (toSidebar) {
    if (searchEl) sidebar.appendChild(searchEl);
    if (filterEl) sidebar.appendChild(filterEl);
    if (submitEl) sidebar.appendChild(submitEl);
  } else {
    const leftPane = document.querySelector("#map .leaflet-top.leaflet-left");
    const rightPane = document.querySelector("#map .leaflet-top.leaflet-right");
    if (searchEl && leftPane) leftPane.appendChild(searchEl);
    if (filterEl && rightPane) rightPane.appendChild(filterEl);
    if (submitEl && leftPane) leftPane.appendChild(submitEl);
  }
}

function setupFullscreenToggle() {
  const embed = document.querySelector(".map-embed");
  const btn = document.getElementById("fullscreen-toggle");
  if (!embed || !btn) return;

  // Echte Fullscreen-API inkl. WebKit-Praefix (Safari). Gibt null zurueck,
  // wenn der Browser die API nicht unterstuetzt (z. B. iOS-Safari).
  function nativeRequest() {
    return embed.requestFullscreen || embed.webkitRequestFullscreen || embed.webkitRequestFullScreen || null;
  }
  function nativeElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }
  function nativeExit() {
    const fn = document.exitFullscreen || document.webkitExitFullscreen;
    if (fn) fn.call(document);
  }

  // CSS-Fallback fuer Browser ohne Fullscreen-API auf beliebigen Elementen.
  function toggleCssFullscreen() {
    const on = !embed.classList.contains("is-css-fullscreen");
    embed.classList.toggle("is-css-fullscreen", on);
    document.body.classList.toggle("has-css-fullscreen", on);
    syncButton();
  }

  function isOpen() {
    return nativeElement() === embed || embed.classList.contains("is-css-fullscreen");
  }

  function syncButton() {
    const open = isOpen();
    btn.classList.toggle("is-fullscreen", open);
    btn.setAttribute("aria-pressed", String(open));
    btn.setAttribute("aria-label", open ? "Vollbild beenden" : "Karte im Vollbild anzeigen");
    moveSidebarControls(!open);
    // Nach dem Layout-Wechsel die Kartengroesse neu berechnen.
    if (map) setTimeout(function () { map.invalidateSize(); }, 100);
  }

  btn.addEventListener("click", function () {
    // Bereits offen -> schliessen
    if (nativeElement() === embed) { nativeExit(); return; }
    if (embed.classList.contains("is-css-fullscreen")) { toggleCssFullscreen(); return; }

    // Oeffnen: echte API bevorzugen, bei Fehler/Unsupport auf CSS ausweichen
    const request = nativeRequest();
    if (request) {
      const result = request.call(embed);
      if (result && typeof result.catch === "function") {
        result.catch(function (e) {
          console.warn("Echtes Vollbild nicht moeglich – CSS-Fallback wird genutzt:", e);
          toggleCssFullscreen();
        });
      }
    } else {
      toggleCssFullscreen();
    }
  });

  // Feuert bei Aktivierung, beim Klick auf den Button UND bei Esc.
  document.addEventListener("fullscreenchange", syncButton);
  document.addEventListener("webkitfullscreenchange", syncButton);

  // Esc auch im CSS-Fallback abfangen (dort liefert der Browser kein fullscreenchange).
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && embed.classList.contains("is-css-fullscreen")) {
      toggleCssFullscreen();
    }
  });
}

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

  addBaseLayerControl();
  setupFullscreenToggle();

  drawingLayer = L.layerGroup().addTo(map);
  analysisLayer = L.layerGroup().addTo(map);
  map.on("popupopen", handlePopupOpen);

  setStatus("Daten werden geladen …");

  // Progressive Heatmap: wird nach jeder geladenen Quelldatei sofort aktualisiert.
  // Kleine Infrastruktur-Features (_small=true) haben eine Bounds-Flaechenschaetzung
  // als _area und kein vollstaendiges Polygon – spart ~80 % Speicher und Kopierzeit.
  function onSourceProgress(feats, loaded, total) {
    allFeatures = keepCurrentStationFeatures(feats);
    applyDisplayFilter();
    buildMarkerLayer(displayedFeatures);
    buildHeatmap(displayedFeatures);
    if (map.getZoom() < CONFIG.vectorZoomThreshold) {
      if (markerLayer && !map.hasLayer(markerLayer)) markerLayer.addTo(map);
      if (heatLayer   && !map.hasLayer(heatLayer))   heatLayer.addTo(map);
    }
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

  localFeatures = loadLocalFeatures();
  allFeatures = keepCurrentStationFeatures(result.features).concat(keepCurrentStationFeatures(localFeatures));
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
  buildMarkerLayer(displayedFeatures);
  buildHeatmap(displayedFeatures);
  updateLayerVisibility();
  map.on("zoomend", handleZoom);
  addSearchControl();
  addFilterControl();
  addEditControl();
  addSubmitControl();
  moveSidebarControls(true);
  setupMobileControlPanels();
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
    try {
      await buildVectorLayerAsync(displayedFeatures);
    } catch (e) {
      console.error("Vektor-Layer-Build fehlgeschlagen:", e);
      vectorLayerBuilding = false;
      setStatus("Detailansicht konnte nicht aufgebaut werden: " + e.message, true);
    }
  }
  updateLayerVisibility();
}

// ---------------------------------------------------------------------------
// Heatmap  (synchron, sehr schnell)
// ---------------------------------------------------------------------------

function buildHeatmap(features) {
  if (heatLayer && map.hasLayer(heatLayer)) map.removeLayer(heatLayer);

  const heatFeatures = features.filter((f) => f.category !== "retained_military");
  const maxArea = Math.max(1, ...heatFeatures.map((f) => f._area || 0));
  const heatPoints = heatFeatures.map((f) => {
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
    const marker = makeOverviewMarker(f, style);
    marker.bindPopup(() => buildPopup(f), { maxWidth: 320 });
    marker.addTo(markerLayer);
  }
}

function makeOverviewMarker(f, style) {
  if (isRetainedMilitaryMarker(f)) {
    return L.circleMarker([f.center[0], f.center[1]], {
      radius:      7,
      color:       style.outlineColor,
      weight:      2,
      fillColor:   style.zoneFill,
      fillOpacity: style.zoneFillOpacity ?? 0.35
    });
  }
  return L.circle([f.center[0], f.center[1]], {
    radius:      f.riskRadiusMeters ?? 1000,
    color:       style.zoneColor,
    weight:      1.5,
    fillColor:   style.zoneFill,
    fillOpacity: 0.25
  });
}

function makeDetailPointMarker(f, style) {
  return L.circleMarker([f.center[0], f.center[1]], {
    radius:      7,
    color:       style.outlineColor,
    weight:      2,
    fillColor:   style.zoneFill,
    fillOpacity: 0.85
  });
}

function isRetainedMilitaryMarker(f) {
  return f && f.category === "retained_military";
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
      "Anlagengrenzen werden berechnet … " +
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

}

function addFeatureToVectorLayer(f) {
  const style = CONFIG.categories[f.category] || CONFIG.fallbackCategory;
  const parts = [];

  // Anlagengrenze (nur Kontur fuer Flaechen, kein Puffer in der Detailansicht)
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
  } else {
    if (isRetainedMilitaryMarker(f)) {
      parts.push(makeOverviewMarker(f, style));
    } else {
      parts.push(makeDetailPointMarker(f, style));
    }
  }

  if (parts.length === 0) return;
  const group = L.featureGroup(parts);
  group.bindPopup(() => buildPopup(f), { maxWidth: 320 });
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
  displayedFeatures = allFeatures.filter((f) => {
    return matchesActiveMilitarySubtypeFilter(f);
  });
}

function keepCurrentStationFeatures(features) {
  return features.filter((f) => !isRetainedMilitaryMarker(f));
}

function matchesActiveMilitarySubtypeFilter(f) {
  if (!f) return false;
  if (f.category !== "military") return true;
  const filters = CONFIG.militarySubtypeFilters || [];
  const active = filters.find((item) => item.id === activeMilitarySubtypeFilter);
  if (!active || !Array.isArray(active.subtypes)) return true;
  return active.subtypes.indexOf(f.subtype || "military_area") !== -1;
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
  refreshNearbyAnalysis();

  // Wenn wir schon in der Detailansicht sind, sofort neu bauen
  if (map.getZoom() >= CONFIG.vectorZoomThreshold) {
    await buildVectorLayerAsync(displayedFeatures);
  }
}

function refreshNearbyAnalysis() {
  const controlEl = document.querySelector(".search-control");
  const marker = analysisLayer && analysisLayer._nearbyMarker;
  if (controlEl && marker) runNearbyAnalysis(marker.getLatLng(), controlEl);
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
    hint.textContent = "Detailansicht: genaue Anlagengrenzen";
  } else if (map.getZoom() >= CONFIG.vectorZoomThreshold && vectorLayerBuilding) {
    hint.textContent = "Anlagengrenzen werden berechnet …";
  } else {
    hint.textContent =
      "Überblick: rote Kreise zeigen Standorte – auf ~10 km reinzoomen für genaue Umrisse";
  }
}

// ---------------------------------------------------------------------------
// Popup
// ---------------------------------------------------------------------------

function buildPopup(f) {
  const subtype = f.subtype ? CONFIG.subtypeLabels[f.subtype] || f.subtype : null;
  const name    = f.name || "Unbenannter Standort";
  const type    = subtype || "Nicht angegeben";

  const rows = [];
  rows.push('<div class="popup-row"><strong>Typ:</strong> ' + escapeHtml(type) + "</div>");
  rows.push('<div class="popup-title">' + escapeHtml(name) + "</div>");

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
  if (/krankenhaus|hospital/i.test(text)) return "Bundeswehrkrankenhaus";
  if (/schule|akademie|ausbildungszentrum/i.test(text)) return "Bundeswehrschule / Ausbildungszentrum";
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

function localTagDetail(tags) {
  const note = tags && tags.note;
  return note ? "Hinweis: " + note : null;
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
// Bearbeitungsmodus fuer eigene lokale Gebiete
// ---------------------------------------------------------------------------

function addEditControl() {
  editControl = L.control({ position: "topleft" });
  editControl.onAdd = function () {
    const div = L.DomUtil.create("div", "edit-control");
    updateEditControlHtml(div);

    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);

    div.addEventListener("click", handleEditControlClick);
    div.addEventListener("change", handleEditControlChange);
    return div;
  };
  editControl.addTo(map);
}

function updateEditControl() {
  const div = document.querySelector(".edit-control");
  if (div) updateEditControlHtml(div);
}

function updateEditControlHtml(div) {
  const drawing = !!drawingState;
  const canFinishDrawing = drawing && drawingState.points.length >= 3;
  div.innerHTML =
    '<div class="edit-title">Eigene Gebiete</div>' +
    '<div class="edit-count">' +
    (drawing
      ? drawingState.points.length + " Punkt(e) gesetzt"
      : localFeatures.length + " lokal gespeichert") +
    "</div>" +
    '<button type="button" class="edit-button edit-toggle' +
    (editModeActive ? " is-active" : "") +
    '" data-edit-action="toggle">' +
    (editModeActive ? "Bearbeiten aus" : "Bearbeiten") +
    "</button>" +
    '<div class="edit-panel' + (editModeActive ? "" : " is-hidden") + '">' +
    '<button type="button" class="edit-button" data-edit-action="draw"' +
    (drawing ? " disabled" : "") + ">Fläche zeichnen</button>" +
    '<button type="button" class="edit-button" data-edit-action="finish"' +
    (!canFinishDrawing ? " disabled" : "") + ">Fläche abschließen</button>" +
    '<button type="button" class="edit-button" data-edit-action="cancel"' +
    (!drawing ? " disabled" : "") + ">Abbrechen</button>" +
    '<button type="button" class="edit-button" data-edit-action="export"' +
    (localFeatures.length === 0 ? " disabled" : "") + ">Export</button>" +
    '<button type="button" class="edit-button" data-edit-action="persist"' +
    (localFeatures.length === 0 ? " disabled" : "") + ">In data speichern</button>" +
    '<label class="edit-file-button">' +
    '<span>Import</span>' +
    '<input type="file" accept="application/json,.json" data-edit-action="import" />' +
    "</label>" +
    '<button type="button" class="edit-button edit-danger" data-edit-action="clear"' +
    (localFeatures.length === 0 ? " disabled" : "") + ">Löschen</button>" +
    "</div>";
}

function handleEditControlClick(e) {
  const button = e.target.closest("[data-edit-action]");
  if (!button || button.tagName === "INPUT" || button.disabled) return;
  L.DomEvent.stop(e);
  const action = button.getAttribute("data-edit-action");

  if (action === "toggle") {
    setEditMode(!editModeActive);
  } else if (action === "draw") {
    startDrawingArea();
  } else if (action === "finish") {
    finishDrawingArea();
  } else if (action === "cancel") {
    cancelDrawingArea();
  } else if (action === "export") {
    exportLocalFeatures();
  } else if (action === "persist") {
    persistLocalFeaturesToDataFiles();
  } else if (action === "clear") {
    clearLocalFeatures();
  }
}

function handleEditControlChange(e) {
  if (e.target.getAttribute("data-edit-action") === "import") {
    importLocalFeatures(e.target.files && e.target.files[0]);
    e.target.value = "";
  }
}

function setEditMode(active) {
  editModeActive = active;
  if (!active) cancelDrawingArea();
  updateEditControl();
}

function startDrawingArea() {
  setEditMode(true);
  cancelDrawingArea();

  drawingState = {
    points: [],
    previewPoint: null
  };

  if (map.doubleClickZoom) map.doubleClickZoom.disable();
  map.getContainer().classList.add("is-drawing-area");
  setTimeout(function () {
    if (!drawingState) return;
    map.on("click", handleDrawClick);
    map.on("mousemove", handleDrawMouseMove);
    map.on("dblclick", handleDrawDoubleClick);
  }, 0);
  updateEditControl();
  setStatus("Fläche zeichnen: Punkte setzen, dann Fläche abschließen oder doppelklicken.");
}

function handleDrawClick(e) {
  if (!drawingState) return;
  drawingState.points.push(e.latlng);
  renderDrawingPreview();
  updateEditControl();
}

function handleDrawMouseMove(e) {
  if (!drawingState) return;
  drawingState.previewPoint = e.latlng;
  renderDrawingPreview();
}

function handleDrawDoubleClick(e) {
  if (e && e.originalEvent) {
    L.DomEvent.stop(e.originalEvent);
  }
  finishDrawingArea();
}

function renderDrawingPreview() {
  if (!drawingLayer || !drawingState) return;
  drawingLayer.clearLayers();

  const points = drawingState.points.slice();
  if (drawingState.previewPoint && points.length > 0) {
    points.push(drawingState.previewPoint);
  }

  for (const p of drawingState.points) {
    L.circleMarker(p, {
      radius: 4,
      color: "#7a0d0d",
      fillColor: "#fff",
      fillOpacity: 1,
      weight: 2
    }).addTo(drawingLayer);
  }

  if (points.length >= 2) {
    L.polyline(points, {
      color: "#7a0d0d",
      weight: 2,
      dashArray: "5 4"
    }).addTo(drawingLayer);
  }

  if (points.length >= 3) {
    L.polygon(points, {
      color: "#7a0d0d",
      weight: 1,
      fillColor: "#e23b3b",
      fillOpacity: 0.14
    }).addTo(drawingLayer);
  }
}

function finishDrawingArea() {
  if (!drawingState) return;

  const points = dedupeLatLngs(drawingState.points);
  if (points.length < 3) {
    setStatus("Mindestens drei Punkte erforderlich.", true);
    return;
  }

  const geometry = latLngsToPolygonGeometry(points);
  stopDrawingArea();
  showFeatureForm(null, geometry);
}

function cancelDrawingArea() {
  if (!drawingState) return;
  stopDrawingArea();
  setStatus("");
}

function stopDrawingArea() {
  drawingState = null;
  if (drawingLayer) drawingLayer.clearLayers();
  map.off("click", handleDrawClick);
  map.off("mousemove", handleDrawMouseMove);
  map.off("dblclick", handleDrawDoubleClick);
  if (map.doubleClickZoom) map.doubleClickZoom.enable();
  map.getContainer().classList.remove("is-drawing-area");
  updateEditControl();
}

function dedupeLatLngs(points) {
  const result = [];
  for (const p of points) {
    const last = result[result.length - 1];
    if (!last || last.lat !== p.lat || last.lng !== p.lng) result.push(p);
  }
  return result;
}

function latLngsToPolygonGeometry(points) {
  const ring = points.map((p) => [p.lng, p.lat]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  return { type: "Polygon", coordinates: [ring] };
}

function showFeatureForm(feature, geometry) {
  closeFeatureForm();

  const isEdit = !!feature;
  const current = feature || {};
  const tags = current.tags || {};
  const detectedState = current.bundeslandSlug
    ? findFederalState(current.bundeslandSlug)
    : detectFederalStateForGeometry(geometry || current.geometry);
  const selectedStateSlug = detectedState ? detectedState.slug : "";
  const modal = document.createElement("div");
  modal.className = "feature-form-backdrop";
  modal.innerHTML =
    '<form class="feature-form" id="feature-form">' +
    '<h2>' + (isEdit ? "Gebiet bearbeiten" : "Gebiet speichern") + "</h2>" +
    '<label>Name<input name="name" type="text" maxlength="120" value="' +
    escapeAttr(current.name || "") + '" /></label>' +
    '<label>Kategorie<select name="category">' + buildCategoryOptions(current.category || "military") +
    "</select></label>" +
    '<label>Subtyp<select name="subtype">' + buildSubtypeOptions(current.subtype || "military_area") +
    "</select></label>" +
    '<label>Bundesland<select name="bundeslandSlug">' + buildFederalStateOptions(selectedStateSlug) +
    "</select></label>" +
    '<input name="riskRadiusMeters" type="hidden" value="' +
    escapeAttr(current.riskRadiusMeters ?? CONFIG.defaultRiskRadiusMeters) + '" />' +
    '<label>Hinweis<textarea name="note" maxlength="500">' +
    escapeHtml(tags.note || "") + "</textarea></label>" +
    '<p class="feature-form-note">Nur öffentliche, nicht-operative Informationen eintragen.</p>' +
    '<div class="feature-form-actions">' +
    '<button type="button" class="edit-button" data-form-action="cancel">Abbrechen</button>' +
    '<button type="submit" class="edit-button edit-primary">Speichern</button>' +
    "</div>" +
    "</form>";

  document.body.appendChild(modal);

  const form = modal.querySelector("form");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    saveFeatureForm(current, geometry || current.geometry, new FormData(form));
    closeFeatureForm();
  });
  modal.addEventListener("click", function (e) {
    if (
      e.target === modal ||
      (e.target.getAttribute && e.target.getAttribute("data-form-action") === "cancel")
    ) {
      closeFeatureForm();
    }
  });

  const nameInput = modal.querySelector('input[name="name"]');
  if (nameInput) nameInput.focus();
}

function closeFeatureForm() {
  const modal = document.querySelector(".feature-form-backdrop");
  if (modal) modal.remove();
}

function buildCategoryOptions(selected) {
  return Object.keys(CONFIG.categories).filter((key) => key !== "retained_military").map((key) => {
    const cat = CONFIG.categories[key];
    return '<option value="' + escapeAttr(key) + '"' +
      (key === selected ? " selected" : "") + ">" +
      escapeHtml(cat.label) +
      "</option>";
  }).join("");
}

function buildSubtypeOptions(selected) {
  const keys = [
    "military_area",
    "barracks",
    "training_area",
    "range",
    "airfield",
    "naval_base",
    "radar_facility",
    "communications_facility",
    "depot",
    "fuel_depot",
    "technical_test_center",
    "office",
    "school",
    "hospital",
    "danger_area",
    "bunker"
  ];
  return keys.map((key) => {
    return '<option value="' + escapeAttr(key) + '"' +
      (key === selected ? " selected" : "") + ">" +
      escapeHtml(CONFIG.subtypeLabels[key] || key) +
      "</option>";
  }).join("");
}

function buildFederalStateOptions(selected) {
  let html = '<option value="">Unbekannt</option>';
  for (const state of FEDERAL_STATES) {
    html += '<option value="' + escapeAttr(state.slug) + '"' +
      (state.slug === selected ? " selected" : "") + ">" +
      escapeHtml(state.label) +
      "</option>";
  }
  return html;
}

function findFederalState(slug) {
  return FEDERAL_STATES.find((state) => state.slug === slug) || null;
}

function detectFederalStateForGeometry(geometry) {
  if (!geometry) return null;
  const center = geometry.type === "Point"
    ? [geometry.coordinates[1], geometry.coordinates[0]]
    : geometryCenter(geometry);
  return detectFederalStateForCenter(center);
}

function detectFederalStateForCenter(center) {
  if (!Array.isArray(center)) return null;
  const lat = center[0];
  const lon = center[1];
  const matches = FEDERAL_STATES.filter((state) => {
    return state.boxes.some((box) => pointInStateBox(lat, lon, box));
  });
  if (matches.length === 0) return null;
  matches.sort((a, b) => stateBoxArea(a) - stateBoxArea(b));
  return matches[0];
}

function pointInStateBox(lat, lon, box) {
  return lat >= box[0] && lon >= box[1] && lat <= box[2] && lon <= box[3];
}

function stateBoxArea(state) {
  return state.boxes.reduce((sum, box) => {
    return sum + Math.abs((box[2] - box[0]) * (box[3] - box[1]));
  }, 0);
}

function saveFeatureForm(existing, geometry, formData) {
  if (!geometry) return;

  const name = String(formData.get("name") || "").trim();
  const category = String(formData.get("category") || "military");
  const subtype = String(formData.get("subtype") || "military_area");
  const bundeslandSlug = String(formData.get("bundeslandSlug") || "").trim();
  const note = String(formData.get("note") || "").trim();
  const radiusValue = Number(formData.get("riskRadiusMeters"));
  const riskRadiusMeters = Number.isFinite(radiusValue)
    ? Math.max(0, Math.min(50000, radiusValue))
    : CONFIG.defaultRiskRadiusMeters;

  const feature = makeLocalFeature({
    id: existing.id || ("local:" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8)),
    name: name || null,
    category: category,
    subtype: subtype,
    bundeslandSlug: bundeslandSlug,
    riskRadiusMeters: riskRadiusMeters,
    note: note,
    geometry: geometry
  });

  const idx = localFeatures.findIndex((item) => item.id === feature.id);
  if (idx >= 0) localFeatures[idx] = feature;
  else localFeatures.push(feature);

  refreshLocalFeatures().catch((e) => console.error(e));
}

function makeLocalFeature(data) {
  const geometry = data.geometry;
  const center = geometry.type === "Point"
    ? [geometry.coordinates[1], geometry.coordinates[0]]
    : geometryCenter(geometry);
  const area = geometry.type === "Point" ? 0 : geometryAreaSqm(geometry);
  const detectedState = data.bundeslandSlug
    ? findFederalState(data.bundeslandSlug)
    : detectFederalStateForCenter(center);
  const bundeslandSlug = detectedState ? detectedState.slug : "";
  const bundesland = detectedState ? detectedState.label : "";

  return {
    id: data.id,
    name: data.name || null,
    category: data.category || "military",
    subtype: data.subtype || "military_area",
    bundesland: bundesland,
    bundeslandSlug: bundeslandSlug,
    sourceLabel: "Eigene Markierung",
    center: center || CONFIG.map.center,
    geometry: geometry,
    riskRadiusMeters: data.riskRadiusMeters ?? CONFIG.defaultRiskRadiusMeters,
    _area: area,
    _small: false,
    _isLocal: true,
    tags: {
      name: data.name || "",
      bundesland: bundesland,
      bundesland_slug: bundeslandSlug,
      note: data.note || "",
      source: "local"
    }
  };
}

function loadLocalFeatures() {
  try {
    const raw = localStorage.getItem(LOCAL_FEATURES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const items = Array.isArray(parsed.features) ? parsed.features : [];
    return items
      .filter((item) => item && item.geometry)
      .map((item) => makeLocalFeature(item));
  } catch (e) {
    console.warn("Eigene Gebiete konnten nicht geladen werden.", e);
    return [];
  }
}

function saveLocalFeatures() {
  const features = localFeatures.map((f) => ({
    id: f.id,
    name: f.name,
    category: f.category,
    subtype: f.subtype,
    bundesland: f.bundesland,
    bundeslandSlug: f.bundeslandSlug,
    riskRadiusMeters: f.riskRadiusMeters,
    note: (f.tags && f.tags.note) || "",
    geometry: f.geometry
  }));
  localStorage.setItem(
    LOCAL_FEATURES_STORAGE_KEY,
    JSON.stringify({ version: 1, features: features })
  );
}

async function refreshLocalFeatures() {
  saveLocalFeatures();
  allFeatures = allFeatures
    .filter((f) => !f._isLocal)
    .concat(keepCurrentStationFeatures(localFeatures));
  updateEditControl();
  await rebuildDisplayLayers();
}

function exportLocalFeatures() {
  const collection = {
    type: "FeatureCollection",
    features: localFeatures.map((f) => ({
      type: "Feature",
      geometry: f.geometry,
      properties: {
        id: f.id,
        name: f.name,
        category: f.category,
        subtype: f.subtype,
        bundesland: f.bundesland,
        bundeslandSlug: f.bundeslandSlug,
        riskRadiusMeters: f.riskRadiusMeters,
        note: (f.tags && f.tags.note) || ""
      }
    }))
  };

  const blob = new Blob([JSON.stringify(collection, null, 2)], {
    type: "application/geo+json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "eigene-gebiete.geojson";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function importLocalFeatures(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function () {
    try {
      const parsed = JSON.parse(String(reader.result || ""));
      const imported = parseImportedLocalFeatures(parsed);
      if (imported.length === 0) {
        setStatus("Keine importierbaren Gebiete gefunden.", true);
        return;
      }
      localFeatures = localFeatures.concat(imported);
      await refreshLocalFeatures();
      setStatus(imported.length + " Gebiet(e) importiert.");
    } catch (e) {
      console.error(e);
      setStatus("Import fehlgeschlagen: " + e.message, true);
    }
  };
  reader.readAsText(file, "utf-8");
}

function parseImportedLocalFeatures(parsed) {
  const importedFeatures = Array.isArray(parsed.features) ? parsed.features : [];
  const items = parsed.type === "FeatureCollection"
    ? importedFeatures.map((f) => ({
        id: f.properties && f.properties.id,
        name: f.properties && f.properties.name,
        category: f.properties && f.properties.category,
        subtype: f.properties && f.properties.subtype,
        bundeslandSlug: f.properties && (f.properties.bundeslandSlug || f.properties.bundesland_slug),
        riskRadiusMeters: f.properties && f.properties.riskRadiusMeters,
        note: f.properties && f.properties.note,
        geometry: f.geometry
      }))
    : importedFeatures;

  return items
    .filter((item) => item && isSupportedLocalGeometry(item.geometry))
    .map((item) => makeLocalFeature({
      id: "local:" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
      name: item.name || null,
      category: item.category || "military",
      subtype: item.subtype || "military_area",
      bundeslandSlug: item.bundeslandSlug || "",
      riskRadiusMeters: Number(item.riskRadiusMeters) || CONFIG.defaultRiskRadiusMeters,
      note: item.note || "",
      geometry: item.geometry
    }));
}

async function persistLocalFeaturesToDataFiles() {
  if (!("showDirectoryPicker" in window)) {
    setStatus("Direktes Schreiben wird von diesem Browser nicht unterstützt.", true);
    return;
  }

  const featuresWithState = localFeatures.filter((f) => f.bundeslandSlug && findFederalState(f.bundeslandSlug));
  if (featuresWithState.length !== localFeatures.length) {
    setStatus("Bitte für alle eigenen Gebiete ein Bundesland setzen.", true);
    return;
  }

  try {
    const dataDir = await window.showDirectoryPicker({ mode: "readwrite" });
    const manifest = await readJsonFromDirectory(dataDir, "sources.json");
    if (!manifest || !Array.isArray(manifest.sources)) {
      setStatus("Bitte den data-Ordner mit sources.json auswählen.", true);
      return;
    }

    const grouped = groupLocalFeaturesByState(featuresWithState);
    for (const slug of Object.keys(grouped)) {
      const state = findFederalState(slug);
      const stateDir = await dataDir.getDirectoryHandle(slug, { create: false });
      const fileName = "manual_military.json";
      const fileHandle = await stateDir.getFileHandle(fileName, { create: true });
      await writeTextFile(
        fileHandle,
        JSON.stringify(buildStateFeatureCollection(grouped[slug]), null, 2) + "\n"
      );
      registerManualSource(manifest, state, slug + "/" + fileName);
    }

    const sourcesHandle = await dataDir.getFileHandle("sources.json", { create: false });
    await writeTextFile(sourcesHandle, JSON.stringify(manifest, null, 2) + "\n");
    setStatus("Eigene Gebiete wurden in data/ gespeichert.");
  } catch (e) {
    if (e && e.name === "AbortError") {
      setStatus("");
      return;
    }
    console.error(e);
    setStatus("Speichern in data/ fehlgeschlagen: " + e.message, true);
  }
}

function groupLocalFeaturesByState(features) {
  return features.reduce((groups, feature) => {
    const slug = feature.bundeslandSlug;
    if (!groups[slug]) groups[slug] = [];
    groups[slug].push(feature);
    return groups;
  }, {});
}

function buildStateFeatureCollection(features) {
  return {
    type: "FeatureCollection",
    features: features.map((f) => ({
      type: "Feature",
      geometry: f.geometry,
      properties: {
        id: f.id,
        name: f.name,
        category: f.category,
        subtype: f.subtype,
        bundesland: f.bundesland,
        bundeslandSlug: f.bundeslandSlug,
        riskRadiusMeters: f.riskRadiusMeters,
        note: (f.tags && f.tags.note) || "",
        source: "local"
      }
    }))
  };
}

function registerManualSource(manifest, state, file) {
  const id = state.slug + "-manual-military";
  const existing = manifest.sources.find((source) => source.id === id || source.file === file);
  const entry = {
    id: id,
    label: state.label + " – eigene Gebiete",
    file: file,
    format: "geojson",
    category: "military",
    riskRadiusMeters: CONFIG.defaultRiskRadiusMeters
  };

  if (existing) {
    Object.assign(existing, entry);
  } else {
    manifest.sources.push(entry);
  }
}

async function readJsonFromDirectory(dirHandle, fileName) {
  const fileHandle = await dirHandle.getFileHandle(fileName, { create: false });
  const file = await fileHandle.getFile();
  return JSON.parse(await file.text());
}

async function writeTextFile(fileHandle, text) {
  const writable = await fileHandle.createWritable();
  await writable.write(text);
  await writable.close();
}

function isSupportedLocalGeometry(geometry) {
  return !!geometry &&
    (geometry.type === "Polygon" || geometry.type === "MultiPolygon" || geometry.type === "Point");
}

function clearLocalFeatures() {
  if (!window.confirm("Alle eigenen Gebiete löschen?")) return;
  localFeatures = [];
  refreshLocalFeatures().catch((e) => console.error(e));
}

function handlePopupOpen(e) {
  const popup = e.popup && e.popup.getElement();
  if (!popup) return;
  popup.querySelectorAll("[data-local-action]").forEach((button) => {
    button.addEventListener("click", function () {
      const id = button.getAttribute("data-feature-id");
      const feature = localFeatures.find((item) => item.id === id);
      if (!feature) return;
      const action = button.getAttribute("data-local-action");
      if (action === "edit") {
        showFeatureForm(feature, feature.geometry);
      } else if (action === "delete") {
        if (!window.confirm("Dieses eigene Gebiet löschen?")) return;
        localFeatures = localFeatures.filter((item) => item.id !== id);
        map.closePopup();
        refreshLocalFeatures().catch((e) => console.error(e));
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Standortsuche und Naehe-Analyse
// ---------------------------------------------------------------------------

function addSearchControl() {
  searchControl = L.control({ position: "topleft" });
  searchControl.onAdd = function () {
    const div = L.DomUtil.create("div", "search-control");
    div.innerHTML =
      '<div class="tool-title">Standort</div>' +
      '<form class="location-search-form">' +
      '<label class="sr-only" for="location-search-input">Adresse oder Ort suchen</label>' +
      '<div class="location-search-row">' +
      '<input id="location-search-input" name="q" type="search" autocomplete="street-address" placeholder="Adresse oder Ort" />' +
      '<button type="submit" title="Suchen">Suchen</button>' +
      "</div>" +
      "</form>" +
      '<div class="nearby-row">' +
      '<select name="nearby-radius" aria-label="Umkreis">' +
      '<option value="25">25 km</option>' +
      '<option value="50" selected>50 km</option>' +
      '<option value="100">100 km</option>' +
      "</select>" +
      '<button type="button" data-nearby-action="locate">Mein Standort</button>' +
      '<button type="button" data-nearby-action="pick">Punkt setzen</button>' +
      '<button type="button" data-nearby-action="clear">Zurücksetzen</button>' +
      "</div>" +
      '<div class="nearby-results" aria-live="polite">Noch kein Standort gesetzt.</div>';

    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);

    const form = div.querySelector(".location-search-form");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      const input = form.querySelector('input[name="q"]');
      geocodeLocation(String(input.value || "").trim(), div);
    });

    div.querySelector('[data-nearby-action="locate"]').addEventListener("click", function () {
      locateUser(div);
    });
    div.querySelector('[data-nearby-action="pick"]').addEventListener("click", function () {
      startNearbyPick(div);
    });
    div.querySelector('[data-nearby-action="clear"]').addEventListener("click", function () {
      clearNearbyAnalysis(div);
    });
    div.querySelector('select[name="nearby-radius"]').addEventListener("change", function () {
      const marker = analysisLayer && analysisLayer._nearbyMarker;
      if (marker) runNearbyAnalysis(marker.getLatLng(), div);
    });

    return div;
  };
  searchControl.addTo(map);
}

async function geocodeLocation(query, controlEl) {
  if (!query) {
    setNearbyResults(controlEl, "Bitte einen Ort oder eine Adresse eingeben.");
    return;
  }

  setNearbyResults(controlEl, "Suche läuft ...");
  try {
    const url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=de&q=" +
      encodeURIComponent(query);
    const res = await fetch(url, {
      headers: { "Accept": "application/json" }
    });
    if (!res.ok) throw new Error("Geocoder nicht erreichbar");
    const items = await res.json();
    if (!Array.isArray(items) || items.length === 0) {
      setNearbyResults(controlEl, "Kein Treffer gefunden.");
      return;
    }
    const hit = items[0];
    const latlng = L.latLng(Number(hit.lat), Number(hit.lon));
    if (!Number.isFinite(latlng.lat) || !Number.isFinite(latlng.lng)) {
      setNearbyResults(controlEl, "Treffer ohne gültige Koordinaten.");
      return;
    }
    map.setView(latlng, Math.max(map.getZoom(), 13));
    runNearbyAnalysis(latlng, controlEl, hit.display_name || query);
  } catch (e) {
    console.error(e);
    setNearbyResults(controlEl, "Suche fehlgeschlagen. Bitte später erneut versuchen.");
  }
}

function locateUser(controlEl) {
  if (!navigator.geolocation) {
    setNearbyResults(controlEl, "Der Browser unterstützt keine Standortfreigabe.");
    return;
  }
  setNearbyResults(controlEl, "Standort wird angefragt ...");
  navigator.geolocation.getCurrentPosition(
    function (pos) {
      const latlng = L.latLng(pos.coords.latitude, pos.coords.longitude);
      map.setView(latlng, Math.max(map.getZoom(), 13));
      runNearbyAnalysis(latlng, controlEl, "Mein Standort");
    },
    function () {
      setNearbyResults(controlEl, "Standortfreigabe wurde nicht erteilt.");
    },
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 }
  );
}

function startNearbyPick(controlEl) {
  setNearbyResults(controlEl, "Bitte einen Punkt in der Karte anklicken.");
  map.getContainer().classList.add("is-picking-location");
  if (nearbyPickHandler) map.off("click", nearbyPickHandler);
  nearbyPickHandler = function (e) {
    map.getContainer().classList.remove("is-picking-location");
    nearbyPickHandler = null;
    runNearbyAnalysis(e.latlng, controlEl, "Gesetzter Punkt");
  };
  map.once("click", nearbyPickHandler);
}

function clearNearbyAnalysis(controlEl) {
  if (nearbyPickHandler) {
    map.off("click", nearbyPickHandler);
    nearbyPickHandler = null;
  }
  map.getContainer().classList.remove("is-picking-location");
  if (analysisLayer) {
    analysisLayer.clearLayers();
    analysisLayer._nearbyMarker = null;
  }
  setNearbyResults(controlEl, "Noch kein Standort gesetzt.");
}

function runNearbyAnalysis(latlng, controlEl, label) {
  if (!analysisLayer) return;
  if (nearbyPickHandler) {
    map.off("click", nearbyPickHandler);
    nearbyPickHandler = null;
  }
  map.getContainer().classList.remove("is-picking-location");
  analysisLayer.clearLayers();
  analysisLayer._nearbyMarker = L.marker(latlng).addTo(analysisLayer);

  const radiusKm = getNearbyRadiusKm(controlEl);
  L.circle(latlng, {
    radius: radiusKm * 1000,
    color: "#2563eb",
    weight: 1.5,
    fillColor: "#60a5fa",
    fillOpacity: 0.08
  }).addTo(analysisLayer);

  const origin = [latlng.lng, latlng.lat];
  const rows = displayedFeatures
    .map((f) => {
      const distanceKm = turf.distance(turf.point(origin), turf.point([f.center[1], f.center[0]]), {
        units: "kilometers"
      });
      return { feature: f, distanceKm: distanceKm, direction: bearingDirection(origin, [f.center[1], f.center[0]]) };
    })
    .filter((item) => item.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  setNearbyResults(controlEl, buildNearbyResultsHtml(rows, radiusKm, label), true);
}

function getNearbyRadiusKm(controlEl) {
  const select = controlEl && controlEl.querySelector('select[name="nearby-radius"]');
  const value = select ? Number(select.value) : 50;
  return Number.isFinite(value) ? value : 50;
}

function buildNearbyResultsHtml(rows, radiusKm, label) {
  const title = label
    ? escapeHtml(label).split(",").slice(0, 2).join(", ")
    : "Ausgewählter Standort";
  let html =
    '<div class="nearby-summary"><b>' + rows.length + "</b> Anlage(n) im Umkreis von " +
    radiusKm + " km</div>" +
    '<div class="nearby-place">' + title + "</div>";

  if (rows.length === 0) {
    return html + '<div class="nearby-empty">Keine angezeigten Anlagen im gewählten Umkreis.</div>';
  }

  html += '<ol class="nearby-list">';
  rows.slice(0, 8).forEach((item) => {
    const f = item.feature;
    const cat = CONFIG.categories[f.category] || CONFIG.fallbackCategory;
    const name = f.name || unnamedFeatureTitle(cat, CONFIG.subtypeLabels[f.subtype] || f.subtype, f.tags);
    html +=
      '<li><button type="button" data-nearby-feature-id="' + escapeAttr(f.id) + '">' +
      '<span>' + escapeHtml(name) + "</span>" +
      '<b>' + formatDistanceKm(item.distanceKm) + " " + escapeHtml(item.direction) + "</b>" +
      "</button></li>";
  });
  html += "</ol>";
  if (rows.length > 8) {
    html += '<div class="nearby-more">+' + (rows.length - 8) + " weitere Anlage(n)</div>";
  }
  return html;
}

function setNearbyResults(controlEl, content, isHtml) {
  const el = controlEl && controlEl.querySelector(".nearby-results");
  if (!el) return;
  if (isHtml) el.innerHTML = content;
  else el.textContent = content;
  el.querySelectorAll("[data-nearby-feature-id]").forEach((button) => {
    button.addEventListener("click", function () {
      const feature = displayedFeatures.find((f) => f.id === button.getAttribute("data-nearby-feature-id"));
      if (!feature) return;
      map.setView([feature.center[0], feature.center[1]], Math.max(map.getZoom(), CONFIG.vectorZoomThreshold));
      L.popup({ maxWidth: 320 })
        .setLatLng([feature.center[0], feature.center[1]])
        .setContent(buildPopup(feature))
        .openOn(map);
    });
  });
}

function formatDistanceKm(km) {
  if (km < 10) return km.toFixed(1).replace(".", ",") + " km";
  return Math.round(km) + " km";
}

function bearingDirection(from, to) {
  const bearing = (turf.bearing(turf.point(from), turf.point(to)) + 360) % 360;
  const dirs = ["N", "NO", "O", "SO", "S", "SW", "W", "NW"];
  return dirs[Math.round(bearing / 45) % 8];
}

// ---------------------------------------------------------------------------
// Filter-Control
// ---------------------------------------------------------------------------

function addFilterControl() {
  filterControl = L.control({ position: "topright" });
  filterControl.onAdd = function () {
    const div = L.DomUtil.create("div", "filter-control");
    div.innerHTML =
      '<div class="filter-title">Anlagentyp</div>' +
      '<div class="filter-note">Militärische Anlagen filtern</div>' +
      buildMilitarySubtypeFilterControl();

    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);

    const subtypeInputs = div.querySelectorAll('input[name="military-subtype-filter"]');
    subtypeInputs.forEach((input) => {
      input.addEventListener("change", function () {
        activeMilitarySubtypeFilter = input.value;
        rebuildDisplayLayers().catch((e) => console.error(e));
      });
    });

    return div;
  };
  filterControl.addTo(map);
}

function buildMilitarySubtypeFilterControl() {
  const filters = CONFIG.militarySubtypeFilters || [];
  let html = '<div class="filter-options" role="radiogroup" aria-label="Militärischer Anlagentyp">';

  for (const filter of filters) {
    const count = countFeaturesForMilitarySubtypeFilter(filter);
    if (filter.id !== "all" && count === 0) continue;
    html +=
      '<label class="filter-option">' +
      '<input type="radio" name="military-subtype-filter" value="' +
      escapeAttr(filter.id) +
      '"' +
      (filter.id === activeMilitarySubtypeFilter ? " checked" : "") +
      " />" +
      "<span>" +
      escapeHtml(filter.label) +
      ' <b>' + count + "</b>" +
      "</span>" +
      "</label>";
  }

  html += "</div>";
  return html;
}

function countFeaturesForMilitarySubtypeFilter(filter) {
  if (!filter || !Array.isArray(filter.subtypes)) {
    return allFeatures.filter((f) => f.category === "military").length;
  }
  return allFeatures.filter((f) => {
    return f.category === "military" &&
      filter.subtypes.indexOf(f.subtype || "military_area") !== -1;
  }).length;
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

// Nur http(s)-URLs als anklickbaren Link zulassen (verhindert javascript:-Schemata
// aus externen OSM-Daten). Gibt eine attribut-sichere URL oder null zurueck.
function safeHttpUrl(value) {
  if (!value || typeof value !== "string") return null;
  const v = value.trim();
  if (!/^https?:\/\//i.test(v)) return null;
  return escapeAttr(v);
}
