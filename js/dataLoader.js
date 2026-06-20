/*
 * Laedt das Manifest (data/sources.json) und alle darin gelisteten Dateien
 * und normalisiert sie in ein einheitliches Feature-Modell:
 *
 *   {
 *     id, name, category, subtype, sourceLabel,
 *     center: [lat, lon],
 *     geometry: <GeoJSON Polygon|MultiPolygon|Point in [lon,lat]>,
 *     riskRadiusMeters,
 *     _area,    // Flaechenschaetzung in m² (aus Bounds, kein Turf noetig)
 *     _small,   // true = kleinere Anlage, standardmaessig ausgeblendet
 *     tags: {...}
 *   }
 *
 * Performance-Strategie:
 *   Fuer Kategorien mit einem minBoundsSqm-Filter (z. B. infrastructure) wird
 *   die vollstaendige Polygon-Geometrie NUR fuer grosse Anlagen geparst.
 *   Kleine Anlagen erhalten nur den Bounds-Mittelpunkt als Point-Geometrie.
 *   Das spart bei grossen Overpass-Dateien (10–20 MB) ~80 % der Array-Kopiervorgaenge.
 *
 * Unterstuetzte Quellformate:
 *   - "overpass": OSM-Overpass-Export ({ elements: [...] })  <- aktuelle Daten
 *   - "points":   einfache Liste [{ name, lat, lon, ... }]   <- spaetere Quellen
 *   - "geojson":  FeatureCollection mit Polygon-/Punkt-Geometrien
 *
 * Progressive Heatmap:
 *   loadAllFeatures() akzeptiert einen optionalen onSourceLoaded-Callback, der
 *   nach jeder geladenen Quelle mit den bisher gesammelten Features aufgerufen
 *   wird. So kann die Heatmap direkt erscheinen, bevor alle Dateien geladen sind.
 */

async function loadManifest() {
  const res = await fetch(CONFIG.manifestUrl, { cache: "no-cache" });
  if (!res.ok) {
    throw new Error(
      "Manifest nicht ladbar (" + res.status + "): " + CONFIG.manifestUrl
    );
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
  if (source.format === "geojson") return parseGeoJson(json, source);
  return parseOverpass(json, source);
}

// Subtyp anhand der je Kategorie konfigurierten Tag-Schluessel bestimmen.
function extractSubtype(tags, category) {
  const keys =
    (CONFIG.subtypeTagKeys && CONFIG.subtypeTagKeys[category]) ||
    (CONFIG.subtypeTagKeys && CONFIG.subtypeTagKeys._default) ||
    [];
  for (const k of keys) {
    if (tags[k]) {
      if (category === "military") return normalizeMilitarySubtype(tags[k], tags);
      return tags[k];
    }
  }
  if (category === "military") {
    return inferMilitarySubtype(tags);
  }
  return null;
}

function normalizeMilitarySubtype(value, tags) {
  const subtype = String(value).trim().toLowerCase();
  if (subtype === "barracks") return "barracks";
  if (subtype === "training_area" || subtype === "traning_area") return "training_area";
  // Außenlandeplätze (Hubschrauber-Übungslandeplätze) gelten als Trainingsplätze,
  // nicht als vollwertige Militärflugplätze.
  if (subtype.indexOf("außenlandeplatz") !== -1 || subtype.indexOf("aussenlandeplatz") !== -1) return "training_area";
  if (subtype.indexOf("landeplatz") !== -1) return "airfield";
  const text = militaryTagText(tags);
  if (/(außenlandeplatz|aussenlandeplatz)/.test(text)) return "training_area";
  if (/(fliegerhorst|flugplatz|airfield|landeplatz)/.test(text)) return "airfield";
  const inferred = inferSpecificMilitarySubtype(tags);
  if (inferred) return inferred;
  if (subtype === "yes") return inferMilitarySubtype(tags) || "military_area";
  if (subtype === "shooting_range") return "range";
  if (subtype === "ammunition" || subtype === "amunition" || subtype === "ammunition;bunker") return "depot";
  if (subtype === "radar") return "radar_facility";
  if (subtype === "communications" || subtype === "airfield radio") return "communications_facility";
  if (subtype === "storage") return "depot";
  return subtype;
}

function inferSpecificMilitarySubtype(tags) {
  const text = militaryTagText(tags);
  if (/(wehrtechnische dienststelle|\bwtd\s*\d+\b)/.test(text)) return "technical_test_center";
  if (/(bundeswehr[- ]dienstleistungszentrum|\bbwdlz\b|dienstleistungszentrum)/.test(text)) return "office";
  if (/(artillerie.{0,60}(feuerstellung|schie\u00dfplatz|schiessplatz|\u00fcbungsfl\u00e4che|uebungsflaeche)|(feuerstellung|schie\u00dfplatz|schiessplatz|\u00fcbungsfl\u00e4che|uebungsflaeche).{0,60}artillerie)/.test(text)) return "training_area";
  if (/(standort\s*[- ]?\s*(\u00fcbungsplatz|uebungsplatz)|st[o0]\s*\u00fcb\s*pl|st[o0]uebpl|st[o0]\u00fcbpl)/.test(text)) return "training_area";
  if (/(krankenhaus|hospital|sanit[aä]tszentrum|sanitaetszentrum)/.test(text)) return "hospital";
  if (/(treibstoff|tanklager|fuel|betriebsstoffdepot|betriebststoffdepot|depot.{0,80}betriebsstoff|betriebsstoff.{0,80}depot)/.test(text)) return "fuel_depot";
  if (/(sonder\s*[- ]?\s*waffenlager|sonderwaffenlager)/.test(text)) return "depot";
  if (/(bundeswehrschule|fachschule|marineschule|unteroffiziersschule|sportschule|panzertruppenschule|artillerieschule|schule|akademie|universit[aä]t|universitaet|ausbildungszentrum|ausbildungseinrichtung)/.test(text)) return "school";
  if (/(munitionsdepot|munitionslager|materialdepot|materiallager|bundeswehrdepot|muna|depot)/.test(text)) return "depot";
  return null;
}

function inferMilitarySubtype(tags) {
  const text = militaryTagText(tags);

  if (!text && tags.landuse === "military") return "military_area";
  if (/(außenlandeplatz|aussenlandeplatz)/.test(text)) return "training_area";
  if (/(fliegerhorst|flugplatz|airfield|landeplatz)/.test(text)) return "airfield";
  const specific = inferSpecificMilitarySubtype(tags);
  if (specific) return specific;
  if (/(radar|funk|fernmeld|sendestelle|technischer zug)/.test(text)) return "communications_facility";
  if (/(wehrwissenschaft|wiweb|institut|pruefstelle|prüfstelle|baainbw)/.test(text)) return "research_facility";
  if (/(schieß|schiess|shooting|range)/.test(text)) return "range";
  if (/(übungsplatz|uebungsplatz|truppenübungsplatz|standortübungsplatz|training)/.test(text)) return "training_area";
  if (/(kaserne|barracks)/.test(text)) return "barracks";
  if (/(marinestützpunkt|marine|naval)/.test(text)) return "naval_base";
  if (/bunker/.test(text)) return "bunker";
  if (tags.landuse === "military") return "military_area";
  return null;
}

function militaryTagText(tags) {
  return [
    tags.name,
    tags["name:de"],
    tags.official_name,
    tags.alt_name,
    tags.description,
    tags["description:de"],
    tags.designation,
    tags.note,
    tags.operator,
    tags.amenity,
    tags.healthcare
  ].filter(Boolean).join(" ").toLowerCase();
}

// ---------------------------------------------------------------------------
// Overpass-Format (ways + relations mit eingebetteter geometry)
// ---------------------------------------------------------------------------
function parseOverpass(json, source) {
  const elements = (json && json.elements) || [];
  const features = [];
  const category  = source.category || "military";

  // Schwellwert fuer den Bounds-Schnellfilter.
  // Wir verwenden einen Sicherheitsfaktor, weil Bounds-Flaeche >= tatsaechliche Flaeche.
  const threshold = CONFIG.smallInfrastructureThresholdSqm || 50;

  for (const el of elements) {
    if (el.type !== "way" && el.type !== "relation") continue; // Nodes ignorieren

    const tags   = el.tags || {};
    const center = boundsCenter(el.bounds);
    if (!center) continue;

    // ----- Bounds-basierter Schnellfilter -----
    // Fuer Kategorien mit aktivem Groessenfilter: Bounds-Flaeche berechnen,
    // ohne die vollstaendige Geometrie zu parsen.
    const boundsArea = el.bounds
      ? quickBoundsAreaSqm(el.bounds, center[0])
      : null;

    const isSmall =
      boundsArea !== null &&
      category === "infrastructure" &&
      boundsArea <= threshold;

    // Geometrie nur parsen wenn die Anlage gross genug ist (spart ~80 % Kopiervorgaenge).
    let geometry = null;
    if (!isSmall) {
      if (el.type === "way")      geometry = wayToGeometry(el);
      else if (el.type === "relation") geometry = relationToGeometry(el);
    }

    // Kleine Anlagen: Point am Mittelpunkt (kein Polygon).
    if (!geometry) {
      geometry = { type: "Point", coordinates: [center[1], center[0]] };
    }

    features.push({
      id:          source.id + ":" + el.type + "/" + el.id,
      name:        tags.name || tags["name:de"] || tags.official_name || tags.alt_name || null,
      category:    category,
      subtype:     extractSubtype(tags, category),
      sourceLabel: source.label || source.id,
      center:      center,
      geometry:    geometry,
      riskRadiusMeters: source.riskRadiusMeters ?? CONFIG.defaultRiskRadiusMeters,
      _area:       boundsArea !== null ? boundsArea : null, // wird in init() verfeinert
      _small:      isSmall,
      tags:        tags
    });
  }

  return features;
}

// ---------------------------------------------------------------------------
// Einfaches Punkt-Format (fuer spaetere Quellen)
// ---------------------------------------------------------------------------
function parsePoints(json, source) {
  const arr = Array.isArray(json) ? json : (json.points || []);
  const features = [];

  for (const p of arr) {
    const lat = typeof p.lat === "number" ? p.lat : p.latitude;
    const lon = typeof p.lon === "number" ? p.lon : (p.lng ?? p.longitude);
    if (typeof lat !== "number" || typeof lon !== "number") continue;

    features.push({
      id:          source.id + ":pt/" + (p.id ?? lat + "," + lon),
      name:        p.name || null,
      category:    p.category || source.category || "military",
      subtype:     p.subtype || null,
      bundesland:  p.bundesland || (p.tags && p.tags.bundesland) || null,
      bundeslandSlug: p.bundeslandSlug || p.bundesland_slug ||
        (p.tags && (p.tags.bundeslandSlug || p.tags.bundesland_slug)) || null,
      sourceLabel: source.label || source.id,
      center:      [lat, lon],
      geometry:    { type: "Point", coordinates: [lon, lat] },
      riskRadiusMeters:
        p.radiusMeters ?? source.riskRadiusMeters ?? CONFIG.defaultRiskRadiusMeters,
      _area:  null,
      _small: false,
      tags:   p.tags || {}
    });
  }

  return features;
}

// ---------------------------------------------------------------------------
// GeoJSON-Format (manuell gepflegte lokale Gebiete)
// ---------------------------------------------------------------------------
function parseGeoJson(json, source) {
  const items = json && json.type === "FeatureCollection" && Array.isArray(json.features)
    ? json.features
    : [];
  const features = [];

  for (const item of items) {
    const geometry = item.geometry;
    if (!geometry || !isSupportedGeoJsonGeometry(geometry)) continue;

    const props = item.properties || {};
    const center = geometry.type === "Point"
      ? [geometry.coordinates[1], geometry.coordinates[0]]
      : geometryCenter(geometry);
    if (!center) continue;

    const category = props.category || source.category || "military";
    const tags = Object.assign({}, props, {
      name: props.name || "",
      note: props.note || ""
    });

    features.push({
      id:          source.id + ":" + (props.id || features.length + 1),
      name:        props.name || null,
      category:    category,
      subtype:     props.subtype || extractSubtype(tags, category),
      bundesland:  props.bundesland || null,
      bundeslandSlug: props.bundeslandSlug || props.bundesland_slug || null,
      sourceLabel: source.label || source.id,
      center:      center,
      geometry:    geometry,
      riskRadiusMeters:
        props.riskRadiusMeters ?? source.riskRadiusMeters ?? CONFIG.defaultRiskRadiusMeters,
      _area:  geometry.type === "Point" ? 0 : geometryAreaSqm(geometry),
      _small: false,
      tags:   tags
    });
  }

  return features;
}

function isSupportedGeoJsonGeometry(geometry) {
  return geometry.type === "Polygon" ||
    geometry.type === "MultiPolygon" ||
    geometry.type === "Point";
}

// ---------------------------------------------------------------------------
// Alle Quellen laden (mit optionalem Progress-Callback fuer progressive Heatmap)
// ---------------------------------------------------------------------------

/*
 * onProgress(features, loaded, total) wird nach jeder geladenen Quelle aufgerufen.
 * So kann die Heatmap direkt nach der ersten Datei erscheinen.
 */
async function loadAllFeatures(onProgress) {
  const sources = await loadManifest();
  const features = [];
  const errors   = [];
  const total    = sources.length;

  for (let i = 0; i < total; i++) {
    const s = sources[i];
    try {
      const feats = await loadSource(s);
      features.push(...feats);
    } catch (e) {
      console.error("Quelle uebersprungen:", s && s.id, e);
      errors.push({ source: s, message: e.message });
    }

    if (typeof onProgress === "function") {
      onProgress([...features], i + 1, total);
    }
  }

  return { features, errors, sources };
}
