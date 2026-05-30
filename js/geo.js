/*
 * Geometrie-Helfer. Wandelt OSM-Overpass-Geometrie in GeoJSON um und kapselt
 * die Turf.js-Aufrufe (Puffer, Flaeche, Mittelpunkt).
 *
 * Wichtig: OSM liefert Punkte als {lat, lon}. GeoJSON erwartet [lon, lat].
 */

// Ring aus [{lat,lon}, ...] -> geschlossener Koordinatenring [[lon,lat], ...]
function ringToCoords(ring) {
  const coords = ring.map((p) => [p.lon, p.lat]);
  if (coords.length === 0) return coords;
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    coords.push([first[0], first[1]]); // Ring schliessen
  }
  return coords;
}

// Overpass-"way" mit eingebetteter geometry -> GeoJSON Polygon
function wayToGeometry(el) {
  if (!el.geometry || el.geometry.length < 3) return null;
  return { type: "Polygon", coordinates: [ringToCoords(el.geometry)] };
}

// Overpass-"relation" (multipolygon) -> GeoJSON MultiPolygon.
// outer-Ringe werden zu Polygonen, inner-Ringe zu Loechern.
function relationToGeometry(el) {
  const members = (el.members || []).filter(
    (m) => m.geometry && m.geometry.length >= 3
  );
  if (members.length === 0) return null;

  const outers = members
    .filter((m) => m.role === "outer")
    .map((m) => ringToCoords(m.geometry));
  const inners = members
    .filter((m) => m.role === "inner")
    .map((m) => ringToCoords(m.geometry));

  // Manche Relationen haben keine Rollen gesetzt -> alles als outer behandeln.
  if (outers.length === 0) {
    const all = members.map((m) => ringToCoords(m.geometry));
    return { type: "MultiPolygon", coordinates: all.map((r) => [r]) };
  }

  const polys = outers.map((o) => [o]); // jedes Element: [outerRing, hole1, ...]

  // Loecher dem umschliessenden outer-Ring zuordnen.
  for (const hole of inners) {
    let idx = 0;
    if (outers.length > 1) {
      try {
        const pt = turf.point(hole[0]);
        idx = outers.findIndex((o) =>
          turf.booleanPointInPolygon(pt, turf.polygon([o]))
        );
        if (idx < 0) idx = 0;
      } catch (e) {
        idx = 0;
      }
    }
    polys[idx].push(hole);
  }

  return { type: "MultiPolygon", coordinates: polys };
}

// Mittelpunkt aus Overpass-bounds -> [lat, lon]
function boundsCenter(b) {
  if (!b) return null;
  return [(b.minlat + b.maxlat) / 2, (b.minlon + b.maxlon) / 2];
}

// Fallback-Mittelpunkt aus einer GeoJSON-Geometrie -> [lat, lon]
function geometryCenter(geometry) {
  try {
    const cc = turf.center(turf.feature(geometry)).geometry.coordinates;
    return [cc[1], cc[0]];
  } catch (e) {
    return null;
  }
}

// 1-km-Puffer (o. a.) um eine Geometrie -> GeoJSON-Geometrie oder null.
// Funktioniert fuer Polygon/MultiPolygon (Puffer um die Grenze) und Point
// (ergibt einen Kreis) gleichermassen.
function bufferGeometry(geometry, km) {
  try {
    const buffered = turf.buffer(turf.feature(geometry), km, {
      units: "kilometers"
    });
    return buffered ? buffered.geometry : null;
  } catch (e) {
    console.warn("Puffer-Berechnung fehlgeschlagen:", e);
    return null;
  }
}

// Flaeche einer Geometrie in m^2 (fuer die Heatmap-Gewichtung).
function geometryAreaSqm(geometry) {
  try {
    return turf.area(turf.feature(geometry));
  } catch (e) {
    return 0;
  }
}

// Schnelle Flaechenschaetzung aus OSM-Bounds in m² (keine GeoJSON-Konvertierung noetig).
// Genauigkeit: ±30 % — ausreichend als Vorfilter.
// lat: Mittelpunkt fuer cos-Korrektur; bei null wird Mitteleuropa (51 °N) angenommen.
function quickBoundsAreaSqm(bounds, midLat) {
  if (!bounds) return null;
  const dlat = bounds.maxlat - bounds.minlat;
  const dlon = bounds.maxlon - bounds.minlon;
  const lat  = midLat != null ? midLat : (bounds.minlat + bounds.maxlat) / 2;
  const mPerLat = 111320;
  const mPerLon = 111320 * Math.cos(lat * Math.PI / 180);
  return dlat * mPerLat * dlon * mPerLon;
}
