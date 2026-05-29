/*
 * Laedt das Manifest (data/sources.json) und alle darin gelisteten Dateien
 * und normalisiert sie in ein einheitliches Feature-Modell:
 *
 *   {
 *     id, name, category, subtype, sourceLabel,
 *     center: [lat, lon],
 *     geometry: <GeoJSON Polygon|MultiPolygon|Point in [lon,lat]>,
 *     riskRadiusMeters,
 *     tags: {...}
 *   }
 *
 * Unterstuetzte Quellformate:
 *   - "overpass": OSM-Overpass-Export ({ elements: [...] })  <- aktuelle Daten
 *   - "points":   einfache Liste [{ name, lat, lon, ... }]   <- spaetere Quellen
 */

async function loadManifest() {
  const res = await fetch(CONFIG.manifestUrl, { cache: "no-cache" });
  if (!res.ok) {
    throw new Error("Manifest nicht ladbar (" + res.status + "): " + CONFIG.manifestUrl);
  }
  const json = await res.json();
  return Array.isArray(json.sources) ? json.sources : [];
}

async function loadSource(source) {
  const url = CONFIG.dataDir + source.file;
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) {
    throw new Error("Datenquelle nicht ladbar (" + res.status + "): " + url);
  }
  const json = await res.json();
  if (source.format === "points") return parsePoints(json, source);
  return parseOverpass(json, source); // Standard
}

// Subtyp anhand der je Kategorie konfigurierten Tag-Schluessel bestimmen.
function extractSubtype(tags, category) {
  const keys =
    (CONFIG.subtypeTagKeys && CONFIG.subtypeTagKeys[category]) ||
    (CONFIG.subtypeTagKeys && CONFIG.subtypeTagKeys._default) ||
    [];
  for (const k of keys) {
    if (tags[k]) return tags[k];
  }
  return null;
}

// --- Overpass-Format (ways + relations mit eingebetteter geometry) ---
function parseOverpass(json, source) {
  const elements = (json && json.elements) || [];
  const features = [];

  for (const el of elements) {
    const tags = el.tags || {};

    let geometry = null;
    if (el.type === "way") geometry = wayToGeometry(el);
    else if (el.type === "relation") geometry = relationToGeometry(el);
    else continue; // Einzel-Nodes ignorieren wir hier (kein Flaechenbezug)

    if (!geometry) continue;

    const center = boundsCenter(el.bounds) || geometryCenter(geometry);
    if (!center) continue;

    const category = source.category || "military";

    features.push({
      id: source.id + ":" + el.type + "/" + el.id,
      name: tags.name || tags["name:de"] || null,
      category: category,
      subtype: extractSubtype(tags, category),
      sourceLabel: source.label || source.id,
      center: center,
      geometry: geometry,
      riskRadiusMeters: source.riskRadiusMeters || CONFIG.defaultRiskRadiusMeters,
      tags: tags
    });
  }

  return features;
}

// --- Einfaches Punkt-Format (fuer spaetere Quellen) ---
function parsePoints(json, source) {
  const arr = Array.isArray(json) ? json : (json.points || []);
  const features = [];

  for (const p of arr) {
    const lat = typeof p.lat === "number" ? p.lat : p.latitude;
    const lon = typeof p.lon === "number" ? p.lon : (p.lng ?? p.longitude);
    if (typeof lat !== "number" || typeof lon !== "number") continue;

    features.push({
      id: source.id + ":pt/" + (p.id ?? lat + "," + lon),
      name: p.name || null,
      category: p.category || source.category || "military",
      subtype: p.subtype || null,
      sourceLabel: source.label || source.id,
      center: [lat, lon],
      geometry: { type: "Point", coordinates: [lon, lat] },
      riskRadiusMeters:
        p.radiusMeters || source.riskRadiusMeters || CONFIG.defaultRiskRadiusMeters,
      tags: p.tags || {}
    });
  }

  return features;
}

// Laedt alle Quellen. Gibt Features, aufgetretene Fehler und die Quellenliste zurueck.
async function loadAllFeatures() {
  const sources = await loadManifest();
  const features = [];
  const errors = [];

  for (const s of sources) {
    try {
      const feats = await loadSource(s);
      features.push(...feats);
    } catch (e) {
      console.error("Quelle uebersprungen:", s && s.id, e);
      errors.push({ source: s, message: e.message });
    }
  }

  return { features, errors, sources };
}
